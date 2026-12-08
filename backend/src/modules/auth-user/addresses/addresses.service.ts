import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CreateAddressDto } from './dto/create-address.dto';
import type { UpdateAddressDto } from './dto/update-address.dto';

/** Số địa chỉ tối đa của một tài khoản (chặn spam bảng address). */
export const MAX_ADDRESSES = 10;

/**
 * UC-03 — sổ địa chỉ nhận hàng. Bất biến: tài khoản có địa chỉ thì có đúng một địa chỉ mặc định.
 * Mọi thao tác chạy trong transaction có khóa dòng user để hai yêu cầu đồng thời không tạo hai địa chỉ mặc định.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly db: PrismaService) {}

  list(userId: string) {
    return this.db.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    });
  }

  create(userId: string, input: CreateAddressDto) {
    return this.inTransaction(userId, async (tx) => {
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES) {
        throw new BadRequestException(`Mỗi tài khoản lưu tối đa ${MAX_ADDRESSES} địa chỉ.`);
      }
      const isDefault = count === 0 || input.isDefault === true;
      if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      return tx.address.create({
        data: {
          userId,
          isDefault,
          recipientName: input.recipientName,
          phone: input.phone,
          province: input.province,
          ward: input.ward,
          addressLine: input.addressLine,
        },
      });
    });
  }

  update(userId: string, id: string, input: UpdateAddressDto) {
    return this.inTransaction(userId, async (tx) => {
      const current = await this.owned(tx, userId, id);
      if (input.isDefault === true && !current.isDefault) {
        await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      // Bỏ chọn mặc định trực tiếp không được phép: phải chọn địa chỉ khác làm mặc định.
      const isDefault = current.isDefault || input.isDefault === true;
      return tx.address.update({ where: { id }, data: { ...this.fields(input), isDefault } });
    });
  }

  setDefault(userId: string, id: string) {
    return this.update(userId, id, { isDefault: true });
  }

  remove(userId: string, id: string) {
    return this.inTransaction(userId, async (tx) => {
      const current = await this.owned(tx, userId, id);
      await tx.address.delete({ where: { id } });
      if (current.isDefault) {
        const next = await tx.address.findFirst({ where: { userId }, orderBy: { id: 'asc' } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
      return { id, deleted: true };
    });
  }

  private fields(input: UpdateAddressDto) {
    return {
      recipientName: input.recipientName,
      phone: input.phone,
      province: input.province,
      ward: input.ward,
      addressLine: input.addressLine,
    };
  }

  private async owned(tx: Prisma.TransactionClient, userId: string, id: string) {
    const address = await tx.address.findFirst({ where: { id, userId } });
    if (!address) throw new NotFoundException('Không tìm thấy địa chỉ.');
    return address;
  }

  private inTransaction<T>(userId: string, run: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM \`user\` WHERE user_id = ${userId} FOR UPDATE`;
      return run(tx);
    });
  }
}
