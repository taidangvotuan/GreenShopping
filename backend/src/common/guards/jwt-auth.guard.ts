import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_OPTIONAL_AUTH_KEY } from '../decorators/optional-auth.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * Guard toàn cục (APP_GUARD): mọi route đều yêu cầu Bearer JWT,
 * trừ route/controller gắn @Public() (bỏ qua JWT) hoặc @OptionalAuth() (JWT không bắt buộc).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    if (this.hasFlag(IS_PUBLIC_KEY, context)) return true;
    return super.canActivate(context);
  }

  handleRequest<TUser>(err: unknown, user: TUser | false, _info: unknown, context: ExecutionContext): TUser {
    // @OptionalAuth: thiếu/hỏng/hết hạn/bị thu hồi token → Guest. JwtStrategy vẫn chạy đủ kiểm tra BM-03
    // (jti thu hồi, user ACTIVE) nên token đã logout không bao giờ được nhận diện là người dùng.
    if (this.hasFlag(IS_OPTIONAL_AUTH_KEY, context)) {
      return (err || !user ? undefined : user) as TUser;
    }
    if (err instanceof UnauthorizedException) throw err;
    if (err || !user) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ hoặc đã hết hạn');
    }
    return user;
  }

  private hasFlag(key: string, context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(key, [context.getHandler(), context.getClass()]) ===
      true
    );
  }
}
