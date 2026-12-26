import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type {
  AuthenticatedUser,
  JwtPayload,
} from '../../../common/interfaces/authenticated-request.interface';
import {
  hashPassword,
  simulatePasswordCheck,
  verifyPassword,
} from '../../../common/utils/password.util';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { MailService } from '../../mail/mail.service';
import {
  AUDIT_ACTION,
  INVALID_CREDENTIALS_MESSAGE,
  normalizeVnPhone,
  PUBLIC_REGISTRATION_ROLE,
  USER_STATUS,
} from './auth.constants';
import type {
  AuthUserDto,
  LoginResponseDto,
  LogoutResponseDto,
  PendingRegistrationDto,
} from './dto/auth-response.dto';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';
import type { VerifyRegistrationDto } from './dto/verify-registration.dto';
import {
  CODE_TTL_MS,
  generateVerificationCode,
  hashVerificationCode,
  MAX_FAILED_ATTEMPTS,
  MAX_SENDS_PER_EMAIL,
  PENDING_TTL_MS,
  RESEND_COOLDOWN_MS,
  sameHash,
  verificationEmail,
} from './registration-code';

/** Thông tin ngữ cảnh request để ghi audit log. */
export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

/** Truy vấn user kèm role → permission (dùng cho login và /auth/me). */
const userWithAccessInclude = {
  roles: {
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
    },
  },
} satisfies Prisma.UserInclude;

type UserWithAccess = Prisma.UserGetPayload<{ include: typeof userWithAccessInclude }>;

const EMAIL_TAKEN_MESSAGE = 'Email đã được sử dụng';
const PHONE_TAKEN_MESSAGE = 'Số điện thoại đã được sử dụng';
const REGISTRATION_GONE_MESSAGE = 'Phiên đăng ký không còn hiệu lực. Vui lòng đăng ký lại';

const tooManyRequests = (message: string) => new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

/** Phần `meta` của lỗi Prisma P2002 (unique constraint) mà ta cần đọc. */
interface UniqueViolationMeta {
  target?: unknown;
  driverAdapterError?: { cause?: { constraint?: { index?: unknown; fields?: unknown } } };
}

/**
 * Trả về chuỗi mô tả cột/index bị trùng (chữ thường) nếu lỗi là P2002, ngược lại null.
 * Prisma 7 + driver adapter MariaDB KHÔNG điền `meta.target`; tên index (vd. `user_phone_key`) nằm ở
 * `meta.driverAdapterError.cause.constraint` → đọc cả hai nguồn để đúng ở mọi phiên bản.
 */
function uniqueViolationTarget(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const { code, meta } = error as { code?: unknown; meta?: UniqueViolationMeta };
  if (code !== 'P2002') return null;
  const constraint = meta?.driverAdapterError?.cause?.constraint;
  const parts: unknown[] = [
    ...(Array.isArray(meta?.target) ? meta.target : [meta?.target]),
    constraint?.index,
    ...(Array.isArray(constraint?.fields) ? constraint.fields : []),
  ];
  return parts
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .toLowerCase();
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Muối của định dạng SHA-256 cũ (xác minh rồi nâng cấp sang bcrypt); cũng là khóa HMAC của mã xác thực email. */
  private readonly legacySalt: string;
  private readonly expiresIn: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    this.legacySalt = config.getOrThrow<string>('PASSWORD_SALT');
    this.expiresIn = config.getOrThrow<string>('JWT_ACCESS_EXPIRES_IN');
  }

  // ------------------------------------------------------------------
  // POST /auth/register — kiểm tra thông tin, gửi mã tới email; CHƯA tạo tài khoản
  // ------------------------------------------------------------------
  async register(dto: RegisterDto): Promise<PendingRegistrationDto> {
    const email = dto.email.toLowerCase();
    const phone = normalizeVnPhone(dto.phone);
    let inviterId: string | undefined;
    if (dto.referralCode) {
      const inviter = await this.prisma.user.findUnique({
        where: { referralCode: dto.referralCode },
        select: { id: true, email: true, phone: true },
      });
      if (!inviter) throw new BadRequestException('Mã mời không hợp lệ');
      if (inviter.email.toLowerCase() === email || (inviter.phone && normalizeVnPhone(inviter.phone) === phone)) {
        throw new BadRequestException('Bạn không thể tự mời chính mình');
      }
      inviterId = inviter.id;
    }

    // SECURITY: Chống SQL Injection bằng parameterized query
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
      select: { email: true, phone: true },
    });
    if (existing) {
      throw new ConflictException(
        existing.email === email ? EMAIL_TAKEN_MESSAGE : PHONE_TAKEN_MESSAGE,
      );
    }

    // Dọn đăng ký quá hạn (chứa thông tin cá nhân) — bảng chỉ giữ dữ liệu trong PENDING_TTL_MS
    await this.prisma.pendingRegistration.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - PENDING_TTL_MS) } },
    });
    await this.assertCanSendCode(email);

    const id = randomUUID();
    const code = generateVerificationCode();
    // BM-02: bcrypt (salt riêng từng hash, cost BCRYPT_COST)
    const passwordHash = await hashPassword(dto.password);
    const now = new Date();
    await this.prisma.pendingRegistration.create({
      data: {
        id,
        email,
        phone,
        fullName: dto.fullName,
        // GS-14: DATE, đã kiểm YYYY-MM-DD có thật ở DTO
        dateOfBirth: new Date(`${dto.dateOfBirth}T00:00:00.000Z`),
        addressLine: dto.address,
        passwordHash,
        inviterId,
        codeHash: hashVerificationCode(this.legacySalt, id, code),
        codeSentAt: now,
        createdAt: now,
      },
    });
    try {
      await this.mail.send(verificationEmail(email, dto.fullName, code));
    } catch (error) {
      await this.prisma.pendingRegistration.deleteMany({ where: { id } });
      throw this.mailFailure(error);
    }
    return this.toPendingRegistration(id, email);
  }

  // ------------------------------------------------------------------
  // POST /auth/register/resend — mã mới, mã cũ hết hiệu lực
  // ------------------------------------------------------------------
  async resendRegistrationCode(id: string): Promise<PendingRegistrationDto> {
    const pending = await this.findPendingRegistration(id);
    const waitMs = pending.codeSentAt.getTime() + RESEND_COOLDOWN_MS - Date.now();
    if (waitMs > 0) {
      throw tooManyRequests(`Vui lòng chờ ${Math.ceil(waitMs / 1000)} giây trước khi gửi lại mã`);
    }
    await this.assertCanSendCode(pending.email);

    const code = generateVerificationCode();
    const codeHash = hashVerificationCode(this.legacySalt, id, code);
    // Điều kiện theo mã cũ: hai yêu cầu gửi lại đồng thời chỉ gửi một email
    const claimed = await this.prisma.pendingRegistration.updateMany({
      where: { id, codeHash: pending.codeHash },
      data: { codeHash, codeSentAt: new Date(), failedAttempts: 0, sendCount: { increment: 1 } },
    });
    if (!claimed.count) throw tooManyRequests('Mã mới vừa được gửi. Vui lòng kiểm tra email');
    try {
      await this.mail.send(verificationEmail(pending.email, pending.fullName, code));
    } catch (error) {
      // Email không đi → trả lại mã cũ và lượt gửi để người dùng thử lại ngay
      await this.prisma.pendingRegistration.updateMany({
        where: { id, codeHash },
        data: {
          codeHash: pending.codeHash,
          codeSentAt: pending.codeSentAt,
          failedAttempts: pending.failedAttempts,
          sendCount: { decrement: 1 },
        },
      });
      throw this.mailFailure(error);
    }
    return this.toPendingRegistration(id, pending.email);
  }

  // ------------------------------------------------------------------
  // POST /auth/register/verify — đúng mã thì tạo tài khoản ACTIVE
  // ------------------------------------------------------------------
  async verifyRegistration(dto: VerifyRegistrationDto, meta: RequestMeta): Promise<AuthUserDto> {
    const { registrationId: id } = dto;
    const pending = await this.findPendingRegistration(id);
    if (pending.codeSentAt.getTime() + CODE_TTL_MS <= Date.now()) {
      throw new BadRequestException('Mã xác thực đã hết hạn. Vui lòng gửi lại mã');
    }
    // SECURITY: trừ lượt TRƯỚC khi so mã, trong một câu UPDATE có điều kiện → gửi song song cũng không vượt giới hạn
    const attempt = await this.prisma.pendingRegistration.updateMany({
      where: { id, codeHash: pending.codeHash, failedAttempts: { lt: MAX_FAILED_ATTEMPTS } },
      data: { failedAttempts: { increment: 1 } },
    });
    if (!attempt.count) {
      throw new BadRequestException('Mã không còn dùng được do nhập sai quá nhiều lần. Vui lòng gửi lại mã');
    }
    if (!sameHash(hashVerificationCode(this.legacySalt, id, dto.code), pending.codeHash)) {
      throw new BadRequestException('Mã xác thực không đúng');
    }

    // SECURITY (BM-06): vai trò cố định phía server — payload không có (và không được có) trường role.
    const roleName = PUBLIC_REGISTRATION_ROLE;
    // SECURITY: Chống SQL Injection bằng parameterized query
    const role = await this.prisma.role.findUnique({ where: { name: roleName } });
    if (!role) {
      // Thiếu dữ liệu seed — lỗi cấu hình hệ thống, không phải lỗi người dùng
      throw new InternalServerErrorException(`Hệ thống chưa khởi tạo vai trò ${roleName}`);
    }

    const { email, phone, fullName, inviterId } = pending;
    try {
      // Tạo tài khoản, vai trò, ví điểm, địa chỉ, lời mời và nhật ký trong cùng giao dịch:
      // bất kỳ bước nào lỗi thì rollback toàn bộ, không để lại tài khoản "nửa vời".
      const user = await this.prisma.$transaction(async (tx) => {
        // Mỗi lần đăng ký chỉ dùng được một lần (bấm xác nhận hai lần → lần sau 410)
        const consumed = await tx.pendingRegistration.deleteMany({ where: { id } });
        if (!consumed.count) throw new GoneException(REGISTRATION_GONE_MESSAGE);

        // SECURITY: Chống SQL Injection bằng parameterized query
        const created = await tx.user.create({
          data: {
            fullName,
            email,
            phone,
            passwordHash: pending.passwordHash,
            // GS-14: ngày sinh lưu ở hồ sơ, không ghi vào nhật ký
            dateOfBirth: pending.dateOfBirth,
            status: USER_STATUS.ACTIVE,
            roles: { create: { roleId: role.id } },
            greenPointAccount: { create: { balance: 0n } },
            // Địa chỉ đăng ký → địa chỉ mặc định. Bảng address tách tỉnh/phường nhưng form đăng ký
            // chỉ có 1 ô địa chỉ → lưu toàn bộ vào address_line; tỉnh/phường bổ sung khi thanh toán.
            addresses: {
              create: {
                recipientName: fullName,
                phone,
                province: '',
                ward: '',
                addressLine: pending.addressLine,
                isDefault: true,
              },
            },
          },
          include: userWithAccessInclude,
        });

        if (inviterId) {
          await tx.referral.create({ data: { inviterId, inviteeId: created.id } });
        }
        await tx.auditLog.create({
          data: {
            actorUserId: created.id,
            action: AUDIT_ACTION.REGISTER,
            entityType: 'User',
            entityId: created.id,
            newValue: { email, phone, fullName, roles: [roleName] },
            note: this.formatMeta(meta),
          },
        });
        return created;
      });

      return this.toAuthUser(user);
    } catch (e) {
      // DL-01: email/SĐT được tài khoản khác dùng trong lúc chờ mã, hoặc hai lần xác thực song song
      // → UNIQUE(email) / UNIQUE(phone) của MySQL chặn lại; báo 409 đúng trường bị trùng.
      const target = uniqueViolationTarget(e);
      if (target?.includes('referral_code') || target?.includes('referralcode')) {
        throw new ConflictException('Chưa tạo được mã mời cho tài khoản. Vui lòng xác nhận lại.');
      }
      if (target !== null) {
        throw new ConflictException(
          target.includes('phone')
            ? PHONE_TAKEN_MESSAGE
            : target.includes('email')
              ? EMAIL_TAKEN_MESSAGE
              : 'Email hoặc số điện thoại đã được sử dụng',
        );
      }
      throw e;
    }
  }

  private async findPendingRegistration(id: string) {
    // SECURITY: Chống SQL Injection bằng parameterized query
    const pending = await this.prisma.pendingRegistration.findUnique({ where: { id } });
    if (!pending || pending.createdAt.getTime() + PENDING_TTL_MS <= Date.now()) {
      throw new GoneException(REGISTRATION_GONE_MESSAGE);
    }
    return pending;
  }

  /** Giới hạn số email mã gửi tới một địa chỉ, tính trên mọi lần đăng ký còn hiệu lực của địa chỉ đó. */
  private async assertCanSendCode(email: string): Promise<void> {
    const { _sum } = await this.prisma.pendingRegistration.aggregate({
      where: { email, createdAt: { gte: new Date(Date.now() - PENDING_TTL_MS) } },
      _sum: { sendCount: true },
    });
    if ((_sum.sendCount ?? 0) >= MAX_SENDS_PER_EMAIL) {
      throw tooManyRequests('Email này đã nhận quá nhiều mã xác thực. Vui lòng thử lại sau 1 giờ');
    }
  }

  private mailFailure(error: unknown): ServiceUnavailableException {
    this.logger.error(`Không gửi được email xác thực: ${String(error)}`);
    return new ServiceUnavailableException('Không gửi được email xác thực. Vui lòng thử lại sau');
  }

  private toPendingRegistration(registrationId: string, email: string): PendingRegistrationDto {
    return {
      registrationId,
      email,
      expiresInSeconds: CODE_TTL_MS / 1000,
      resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
    };
  }

  // ------------------------------------------------------------------
  // POST /auth/login
  // ------------------------------------------------------------------
  async login(dto: LoginDto, meta: RequestMeta): Promise<LoginResponseDto> {
    const identifier = dto.identifier.trim();
    // DL-01: email và SĐT đều UNIQUE → mỗi định danh trỏ tới đúng một tài khoản
    const where: Prisma.UserWhereUniqueInput = identifier.includes('@')
      ? { email: identifier.toLowerCase() }
      : { phone: normalizeVnPhone(identifier) };

    // SECURITY: Chống SQL Injection bằng parameterized query
    // (identifier chỉ được truyền như GIÁ TRỊ tham số, không bao giờ nối chuỗi SQL)
    const user = await this.prisma.user.findUnique({ where, include: userWithAccessInclude });

    if (!user) {
      // Vẫn chạy một lần so khớp bcrypt để thời gian phản hồi tương đương → khó dò email/SĐT tồn tại
      await simulatePasswordCheck(dto.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }
    const passwordCheck = await verifyPassword(dto.password, user.passwordHash, this.legacySalt);
    if (!passwordCheck.valid) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }
    // BM-02: hash SHA-256 cũ (hoặc bcrypt cost thấp) → nâng cấp sang bcrypt ngay khi mật khẩu đúng
    if (passwordCheck.needsRehash) {
      await this.upgradePasswordHash(user.id, user.passwordHash, dto.password);
    }

    // Chỉ báo trạng thái tài khoản SAU KHI mật khẩu đúng (tránh lộ thông tin cho kẻ dò)
    if (user.status !== USER_STATUS.ACTIVE) {
      throw new ForbiddenException(this.statusMessage(user.status));
    }

    const authUser = this.toAuthUser(user);
    const payload: JwtPayload = {
      sub: user.id,
      // BM-03: định danh phiên — logout thu hồi đúng token này
      jti: randomUUID(),
      email: user.email,
      roles: authUser.roles,
      permissions: authUser.permissions,
    };
    const accessToken = await this.jwt.signAsync(payload);

    // SECURITY: Chống SQL Injection bằng parameterized query
    await this.prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: AUDIT_ACTION.LOGIN,
        entityType: 'User',
        entityId: user.id,
        note: this.formatMeta(meta),
      },
    });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: this.expiresIn,
      user: authUser,
    };
  }

  // ------------------------------------------------------------------
  // POST /auth/logout — thu hồi access token hiện tại (jti) + ghi nhật ký
  // ------------------------------------------------------------------
  async logout(user: AuthenticatedUser, meta: RequestMeta): Promise<LogoutResponseDto> {
    // SECURITY (BM-03): JwtStrategy từ chối jti đã thu hồi cho tới khi token tự hết hạn.
    // SECURITY: Chống SQL Injection bằng parameterized query
    await this.prisma.$transaction([
      this.prisma.revokedToken.upsert({
        where: { jti: user.jti },
        create: { jti: user.jti, userId: user.userId, expiresAt: user.tokenExpiresAt },
        update: {},
      }),
      this.prisma.auditLog.create({
        data: {
          actorUserId: user.userId,
          action: AUDIT_ACTION.LOGOUT,
          entityType: 'User',
          entityId: user.userId,
          note: this.formatMeta(meta),
        },
      }),
    ]);
    await this.pruneExpiredRevocations();
    return { loggedOut: true };
  }

  // ------------------------------------------------------------------
  // GET /auth/me
  // ------------------------------------------------------------------
  async getProfile(userId: string): Promise<AuthUserDto> {
    // SECURITY: Chống SQL Injection bằng parameterized query
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: userWithAccessInclude,
    });
    if (!user) throw new UnauthorizedException('Tài khoản không tồn tại');
    return this.toAuthUser(user);
  }

  async updateProfile(userId: string, fullName: string): Promise<AuthUserDto> {
    try {
      const user = await this.prisma.user.update({
        where: { id: userId, status: USER_STATUS.ACTIVE },
        data: { fullName },
        include: userWithAccessInclude,
      });
      return this.toAuthUser(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new UnauthorizedException('Tài khoản không còn hoạt động');
      }
      throw error;
    }
  }

  /**
   * UC-03: đổi mật khẩu. Xác minh mật khẩu hiện tại (bcrypt hoặc hash SHA-256 cũ), mật khẩu mới phải khác mật khẩu cũ,
   * lưu bcrypt cost 12 với điều kiện hash chưa đổi ở request khác, ghi audit log PASSWORD_CHANGE (không lưu mật khẩu).
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ changed: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, status: true },
    });
    if (!user || user.status !== USER_STATUS.ACTIVE) {
      throw new UnauthorizedException('Tài khoản không còn hoạt động');
    }
    const check = await verifyPassword(currentPassword, user.passwordHash, this.legacySalt);
    if (!check.valid) throw new BadRequestException('Mật khẩu hiện tại không đúng');
    if (currentPassword === newPassword) {
      throw new BadRequestException('Mật khẩu mới phải khác mật khẩu hiện tại');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: userId, passwordHash: user.passwordHash },
        data: { passwordHash: await hashPassword(newPassword) },
      });
      if (result.count) {
        await tx.auditLog.create({
          data: { actorUserId: userId, action: AUDIT_ACTION.PASSWORD_CHANGE, entityType: 'User', entityId: userId },
        });
      }
      return result.count;
    });
    if (!updated) throw new ConflictException('Mật khẩu vừa được thay đổi ở phiên khác. Vui lòng thử lại.');
    return { changed: true };
  }

  // ------------------------------------------------------------------
  /**
   * Ghi hash bcrypt mới. Điều kiện theo hash cũ → không ghi đè nếu mật khẩu vừa đổi ở request khác.
   * Lỗi ở bước này không chặn đăng nhập (mật khẩu đã đúng); lần đăng nhập sau sẽ thử nâng cấp lại.
   */
  private async upgradePasswordHash(
    userId: string,
    currentHash: string,
    password: string,
  ): Promise<void> {
    try {
      // SECURITY: Chống SQL Injection bằng parameterized query
      await this.prisma.user.updateMany({
        where: { id: userId, passwordHash: currentHash },
        data: { passwordHash: await hashPassword(password) },
      });
    } catch (error) {
      this.logger.warn(`Không nâng cấp được hash mật khẩu của user ${userId}: ${String(error)}`);
    }
  }

  /** Bản ghi thu hồi chỉ cần giữ tới khi token tự hết hạn — dọn dần để bảng không phình. */
  private async pruneExpiredRevocations(): Promise<void> {
    try {
      await this.prisma.revokedToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    } catch (error) {
      this.logger.warn(`Không dọn được revoked_token đã hết hạn: ${String(error)}`);
    }
  }

  private toAuthUser(user: UserWithAccess): AuthUserDto {
    const roles = user.roles.map((ur) => ur.role.name);
    const permissions = [
      ...new Set(
        user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.permissionCode)),
      ),
    ].sort();
    // Chủ động liệt kê field → password_hash không bao giờ lọt ra response
    return {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString().slice(0, 10) : null,
      status: user.status,
      roles,
      permissions,
      createdAt: user.createdAt,
    };
  }

  private statusMessage(status: string): string {
    switch (status) {
      case USER_STATUS.LOCKED:
        return 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên';
      case USER_STATUS.PENDING:
        return 'Tài khoản đang chờ kích hoạt';
      default:
        return 'Tài khoản đã ngừng hoạt động';
    }
  }

  private formatMeta(meta: RequestMeta): string | null {
    const parts = [
      meta.ip ? `ip=${meta.ip}` : null,
      meta.userAgent ? `ua=${meta.userAgent.slice(0, 255)}` : null,
    ].filter(Boolean);
    return parts.length ? parts.join('; ') : null;
  }
}
