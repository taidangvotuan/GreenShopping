import { PartialType } from '@nestjs/swagger';
import { CreateShopDto } from './create-shop.dto';

/**
 * PATCH /shops/:shopId — chủ shop cập nhật thông tin. Shop đang REJECTED → cập nhật đồng nghĩa gửi duyệt lại
 * (chuyển PENDING). Không có trường status: trạng thái chỉ đổi qua luồng duyệt của Staff.
 */
export class UpdateShopDto extends PartialType(CreateShopDto) {}
