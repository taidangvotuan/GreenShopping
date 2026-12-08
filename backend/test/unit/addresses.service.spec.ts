import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AddressesService, MAX_ADDRESSES } from '../../src/modules/auth-user/addresses/addresses.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const USER_ID = '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11';
const input = {
  recipientName: 'Khách hàng',
  phone: '0901234567',
  province: 'TP Hồ Chí Minh',
  ward: 'Phường Bến Thành',
  addressLine: '01 Lê Lợi',
};

function setup(options: { count?: number; existing?: { id: string; isDefault: boolean } | null; next?: { id: string } | null }) {
  const tx = {
    $queryRaw: jest.fn(),
    address: {
      count: jest.fn().mockResolvedValue(options.count ?? 0),
      updateMany: jest.fn(),
      create: jest.fn((args: { data: unknown }) => args.data),
      update: jest.fn((args: { data: unknown }) => args.data),
      delete: jest.fn(),
      findFirst: jest
        .fn()
        .mockResolvedValueOnce(options.existing ?? null)
        .mockResolvedValueOnce(options.next ?? null),
    },
  };
  const db = { $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)) };
  return { service: new AddressesService(db as unknown as PrismaService), tx };
}

describe('AddressesService — UC-03 sổ địa chỉ', () => {
  it('địa chỉ đầu tiên tự là mặc định, khóa dòng user trước khi ghi', async () => {
    const { service, tx } = setup({ count: 0 });
    await expect(service.create(USER_ID, input)).resolves.toMatchObject({ isDefault: true, userId: USER_ID });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('thêm địa chỉ mặc định mới → bỏ mặc định của địa chỉ cũ', async () => {
    const { service, tx } = setup({ count: 2 });
    await service.create(USER_ID, { ...input, isDefault: true });
    expect(tx.address.updateMany).toHaveBeenCalledWith({ where: { userId: USER_ID }, data: { isDefault: false } });
  });

  it(`tối đa ${MAX_ADDRESSES} địa chỉ`, async () => {
    const { service } = setup({ count: MAX_ADDRESSES });
    await expect(service.create(USER_ID, input)).rejects.toThrow(BadRequestException);
  });

  it('không bỏ được cờ mặc định trực tiếp (luôn còn đúng một địa chỉ mặc định)', async () => {
    const { service } = setup({ existing: { id: 'a1', isDefault: true } });
    await expect(service.update(USER_ID, 'a1', { isDefault: false })).resolves.toMatchObject({ isDefault: true });
  });

  it('xóa địa chỉ mặc định → địa chỉ còn lại kế tiếp thành mặc định', async () => {
    const { service, tx } = setup({ existing: { id: 'a1', isDefault: true }, next: { id: 'a2' } });
    await service.remove(USER_ID, 'a1');
    expect(tx.address.update).toHaveBeenCalledWith({ where: { id: 'a2' }, data: { isDefault: true } });
  });

  it('địa chỉ của người khác → 404', async () => {
    const { service } = setup({ existing: null });
    await expect(service.remove(USER_ID, 'a9')).rejects.toThrow(NotFoundException);
  });
});
