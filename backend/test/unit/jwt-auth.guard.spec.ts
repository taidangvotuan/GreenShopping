import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_OPTIONAL_AUTH_KEY } from '../../src/common/decorators/optional-auth.decorator';
import { IS_PUBLIC_KEY } from '../../src/common/decorators/public.decorator';
import { JwtAuthGuard } from '../../src/common/guards/jwt-auth.guard';

const user = { userId: 'user-1' };

function guardWith(flags: Record<string, boolean>) {
  const reflector = {
    getAllAndOverride: jest.fn((key: string) => flags[key]),
  } as unknown as Reflector;
  const context = { getHandler: () => undefined, getClass: () => undefined } as unknown as ExecutionContext;
  return { guard: new JwtAuthGuard(reflector), context };
}

describe('JwtAuthGuard', () => {
  it('@Public: cho qua ngay, không chạy passport', () => {
    const { guard, context } = guardWith({ [IS_PUBLIC_KEY]: true });
    expect(guard.canActivate(context)).toBe(true);
  });

  describe('route thường (bắt buộc JWT)', () => {
    const { guard, context } = guardWith({});

    it('token hợp lệ → trả user', () => {
      expect(guard.handleRequest(null, user, undefined, context)).toBe(user);
    });

    it('thiếu/hỏng token → 401', () => {
      expect(() => guard.handleRequest(null, false, undefined, context)).toThrow(UnauthorizedException);
      expect(() => guard.handleRequest(new Error('jwt malformed'), false, undefined, context)).toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('@OptionalAuth (danh sách/chi tiết sản phẩm)', () => {
    const { guard, context } = guardWith({ [IS_OPTIONAL_AUTH_KEY]: true });

    it('token hợp lệ → nhận diện người dùng (để tính isFavorited)', () => {
      expect(guard.handleRequest(null, user, undefined, context)).toBe(user);
    });

    it.each([
      ['không có token', null],
      ['token hết hạn / sai chữ ký', new Error('jwt expired')],
      ['token đã thu hồi / tài khoản bị khóa', new UnauthorizedException()],
    ])('%s → Guest (undefined), KHÔNG 401', (_label, err) => {
      expect(guard.handleRequest(err, false, undefined, context)).toBeUndefined();
    });
  });
});
