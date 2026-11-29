import { SetMetadata } from '@nestjs/common';

export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';

/**
 * Route công khai nhưng CÁ NHÂN HÓA khi có Bearer JWT hợp lệ (vd. `isFavorited` ở danh sách sản phẩm).
 * Không có token, token hỏng, hết hạn hoặc đã bị thu hồi → xử lý như Guest (`request.user` = undefined),
 * KHÔNG trả 401: trang công khai không được đẩy khách về /login chỉ vì cookie phiên cũ.
 * Khác @Public(): @Public bỏ qua JWT hoàn toàn nên route không biết người xem là ai.
 */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
