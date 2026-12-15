import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { RoleName } from '../../../common/decorators/roles.decorator';
import { pageArgs, pageMeta, type PaginationQueryDto } from '../../../common/utils/pagination.util';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { AUDIT_ACTION, USER_STATUS } from '../auth/auth.constants';
import type { UpdateUserStatusDto } from './dto/update-user-status.dto';
import type { UserFilterDto } from './dto/user-filter.dto';

export interface RoleAssignmentResult {
  userId: string;
  previousRoles: string[];
  roles: string[];
  changed: boolean;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  async greenCoins(userId: string) {
    const account = await this.prisma.greenPointAccount.findUnique({
      where: { userId },
      select: { balance: true },
    });
    return { balance: (account?.balance ?? 0n).toString() };
  }

  async referrals(userId: string, query: PaginationQueryDto) {
    const { page, limit, skip, take } = pageArgs(query);
    const where = { inviterId: userId };
    const [user, referrals, total, qualifiedCount] = await this.prisma.$transaction([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { referralCode: true } }),
      this.prisma.referral.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          status: true,
          createdAt: true,
          qualifiedAt: true,
          invitee: { select: { fullName: true } },
        },
      }),
      this.prisma.referral.count({ where }),
      this.prisma.referral.count({ where: { ...where, status: 'QUALIFIED' } }),
    ]);
    return {
      referralCode: user.referralCode,
      qualifiedCount,
      items: referrals.map(({ invitee, ...referral }) => ({ ...referral, inviteeName: invitee.fullName })),
      meta: pageMeta(total, page, limit),
    };
  }

  /** Danh sách tài khoản cho ADMIN/STAFF — không trả password_hash. */
  async findAll(filter: UserFilterDto) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const where = filter.keyword
      ? {
          OR: [
            { email: { contains: filter.keyword } },
            { fullName: { contains: filter.keyword } },
            { phone: { contains: filter.keyword } },
          ],
        }
      : {};

    // SECURITY: Chống SQL Injection bằng parameterized query
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          status: true,
          createdAt: true,
          roles: { select: { role: { select: { name: true } } } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: items.map(({ id, roles, ...rest }) => ({
        userId: id,
        ...rest,
        roles: roles.map((r) => r.role.name),
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * SECURITY (BM-06): luồng cấp quyền DUY NHẤT — chỉ ADMIN gọi được (xem UsersController).
   * Thay toàn bộ vai trò của tài khoản bằng `roleName` và ghi audit log có cấu trúc:
   * actorUserId = actorId, entityId = targetUserId, oldValue/newValue = vai trò cũ/mới, createdAt = timestamp.
   * JwtStrategy đọc roles từ CSDL ở mỗi request → quyền mới/thu hồi có hiệu lực ngay với token đang dùng.
   */
  async assignRole(
    actorId: string,
    targetId: string,
    roleName: RoleName,
  ): Promise<RoleAssignmentResult> {
    if (actorId.toLowerCase() === targetId.toLowerCase()) {
      // Chặn ADMIN tự đổi quyền của mình (tránh tự khóa mất quản trị viên cuối cùng)
      throw new BadRequestException('Không thể tự thay đổi vai trò của chính mình');
    }

    const timestamp = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const { user_id: targetUserId } = await this.lockManagedUser(tx, actorId, targetId);

      const role = await tx.role.findUnique({ where: { name: roleName }, select: { id: true } });
      if (!role) {
        throw new InternalServerErrorException(`Hệ thống chưa khởi tạo vai trò ${roleName}`);
      }

      const current = await tx.userRole.findMany({
        where: { userId: targetUserId },
        select: { role: { select: { name: true } } },
      });
      const previousRoles = current.map((userRole) => userRole.role.name).sort();
      if (previousRoles.length === 1 && previousRoles[0] === roleName) {
        return { userId: targetUserId, previousRoles, roles: previousRoles, changed: false };
      }

      await tx.userRole.deleteMany({ where: { userId: targetUserId } });
      await tx.userRole.create({ data: { userId: targetUserId, roleId: role.id } });
      await tx.auditLog.create({
        data: {
          actorUserId: actorId,
          action: AUDIT_ACTION.ROLE_CHANGE,
          entityType: 'User',
          entityId: targetUserId,
          oldValue: { roles: previousRoles },
          newValue: { roles: [roleName] },
          createdAt: timestamp,
        },
      });
      return { userId: targetUserId, previousRoles, roles: [roleName], changed: true };
    });

    if (result.changed) {
      // Log JSON một dòng cho hệ thống thu thập log, song song với bản ghi audit_log trong CSDL
      this.logger.log(
        JSON.stringify({
          event: 'user.role_changed',
          actorId,
          targetUserId: result.userId,
          oldRole: result.previousRoles.join(',') || null,
          newRole: roleName,
          timestamp: timestamp.toISOString(),
        }),
      );
    }
    return result;
  }

  async updateStatus(actorId: string, targetId: string, { status, reason }: UpdateUserStatusDto) {
    // Khi khóa tài khoản, Admin thực hiện phải khác tài khoản đích và còn hoạt động đến lúc commit.
    // Vì vậy luôn còn ít nhất một Admin hoạt động, kể cả khi đồng thời có yêu cầu đổi vai trò.
    if (status === USER_STATUS.LOCKED && actorId.toLowerCase() === targetId.toLowerCase()) {
      throw new BadRequestException('Không thể tự khóa tài khoản của chính mình');
    }

    return this.prisma.$transaction(async (tx) => {
      const { user_id: userId, status: previousStatus } = await this.lockManagedUser(
        tx,
        actorId,
        targetId,
      );
      if (previousStatus !== USER_STATUS.ACTIVE && previousStatus !== USER_STATUS.LOCKED) {
        throw new ConflictException(
          'Chỉ có thể khóa hoặc mở khóa tài khoản đang hoạt động hoặc bị khóa',
        );
      }

      const result = { userId, previousStatus, status, changed: previousStatus !== status };
      if (!result.changed) return result;

      await tx.user.update({ where: { id: userId }, data: { status } });
      await tx.auditLog.create({
        data: {
          actorUserId: actorId,
          action: AUDIT_ACTION.USER_STATUS_CHANGE,
          entityType: 'User',
          entityId: userId,
          oldValue: { status: previousStatus },
          newValue: { status },
          note: reason,
        },
      });
      return result;
    });
  }

  private async lockManagedUser(tx: Prisma.TransactionClient, actorId: string, targetId: string) {
    // Cùng thứ tự khóa cho cả hai thao tác để quyền ADMIN còn hiệu lực đến khi commit.
    const users = await tx.$queryRaw<{ user_id: string; status: string }[]>`
      SELECT user_id, status FROM \`user\`
      WHERE user_id IN (${actorId}, ${targetId}) ORDER BY user_id FOR UPDATE`;
    const actor = users.find(({ user_id }) => user_id.toLowerCase() === actorId.toLowerCase());
    if (actor?.status !== USER_STATUS.ACTIVE) {
      throw new ForbiddenException('Bạn không còn quyền quản trị tài khoản');
    }
    const adminRole = await tx.userRole.findFirst({
      where: { userId: actor.user_id, role: { name: 'ADMIN' } },
      select: { userId: true },
    });
    if (!adminRole) throw new ForbiddenException('Bạn không còn quyền quản trị tài khoản');

    const target = users.find(({ user_id }) => user_id.toLowerCase() === targetId.toLowerCase());
    if (!target) throw new NotFoundException('Không tìm thấy tài khoản');
    return target;
  }
}
