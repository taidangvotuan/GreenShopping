import { BadRequestException, Injectable } from '@nestjs/common';
import type { PackagingOption, Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export type PackagingChoice = Pick<
  PackagingOption,
  'id' | 'code' | 'name' | 'emissionGrams' | 'isEco' | 'isDefault'
>;

const choiceSelect = {
  id: true,
  code: true,
  name: true,
  description: true,
  emissionGrams: true,
  isEco: true,
  isDefault: true,
  sortOrder: true,
} as const satisfies Prisma.PackagingOptionSelect;

/** Eco-Packaging (bản tối giản): danh sách bao bì nạp sẵn bằng migration/seed, không có màn hình quản lý. */
@Injectable()
export class PackagingService {
  constructor(private readonly db: PrismaService) {}

  /** GET /packaging-options — các bao bì đang dùng, bao bì mặc định đứng đầu theo sort_order. */
  list(db: Prisma.TransactionClient = this.db) {
    return db.packagingOption.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      select: choiceSelect,
    });
  }

  /**
   * Gán bao bì cho từng shop trong đơn: shop không chọn dùng bao bì mặc định. Mã không tồn tại/đã ngưng → 400.
   * Trả về cả bao bì mặc định để làm mốc so sánh CO2e.
   */
  async resolve(
    selections: ReadonlyMap<string, string>,
    db: Prisma.TransactionClient = this.db,
  ): Promise<{ byShop: (shopId: string) => PackagingChoice | null; fallback: PackagingChoice | null }> {
    const options = await this.list(db);
    const byId = new Map(options.map((option) => [option.id, option]));
    for (const optionId of selections.values()) {
      if (!byId.has(optionId)) {
        throw new BadRequestException('Lựa chọn bao bì không hợp lệ hoặc đã ngừng áp dụng.');
      }
    }
    const fallback = options.find((option) => option.isDefault) ?? options[0] ?? null;
    return {
      byShop: (shopId) => {
        const selected = selections.get(shopId);
        return (selected ? byId.get(selected) : undefined) ?? fallback;
      },
      fallback,
    };
  }
}
