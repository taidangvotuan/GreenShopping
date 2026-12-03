import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthenticatedUser } from '../../src/common/interfaces/authenticated-request.interface';
import {
  buildCategoryTree,
  CategoriesService,
} from '../../src/modules/shop-product/categories/categories.service';
import type { PrismaService } from '../../src/prisma/prisma.service';

const STAFF: AuthenticatedUser = {
  userId: '7d4f6f0e-2a59-4a8e-9a43-0b6f3f6b1c11',
  email: 'staff@test.vn',
  roles: ['STAFF'],
  permissions: [],
  jti: 'jti',
  tokenExpiresAt: new Date(),
};
const ROOT = '5e7a2f8c-1b3d-4c6e-8f0a-2b4c6d8e0f1a';
const CHILD = '6f8b3a9d-2c4e-4d7f-9a1b-3c5d7e9f1a2b';

function setup() {
  const tx = {
    category: {
      create: jest.fn().mockResolvedValue({ id: 'new', parentId: ROOT, name: 'Con', slug: 'con', status: 'ACTIVE' }),
      delete: jest.fn(),
    },
    auditLog: { create: jest.fn() },
  };
  const db = {
    category: { findUnique: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  return { tx, db, service: new CategoriesService(db as unknown as PrismaService) };
}

describe('CategoriesService — danh mục 2 cấp (UC-10)', () => {
  it('tạo danh mục con dưới danh mục gốc; slug tự sinh không dấu; ghi audit', async () => {
    const { db, tx, service } = setup();
    db.category.findUnique.mockImplementation(({ where }: { where: { id?: string; slug?: string } }) =>
      Promise.resolve(where.id === ROOT ? { id: ROOT, parentId: null, status: 'ACTIVE' } : null),
    );
    await service.create(STAFF, { name: 'Đồ dùng nhà bếp', parentId: ROOT });
    expect(tx.category.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: { name: 'Đồ dùng nhà bếp', slug: 'do-dung-nha-bep', parentId: ROOT, status: 'ACTIVE' } }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'CATEGORY_CREATE', actorUserId: STAFF.userId }),
    });
  });

  it('không cho tạo cấp 3 (cha là danh mục con) → 400', async () => {
    const { db, tx, service } = setup();
    db.category.findUnique.mockResolvedValue({ id: CHILD, parentId: ROOT, status: 'ACTIVE' });
    await expect(service.create(STAFF, { name: 'Cấp ba', parentId: CHILD })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.category.create).not.toHaveBeenCalled();
  });

  it('tên trùng trong cùng cấp → 409', async () => {
    const { db, service } = setup();
    db.category.findFirst.mockResolvedValue({ id: 'dup' });
    await expect(service.create(STAFF, { name: 'Nhà bếp' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('chặn xóa danh mục đang có sản phẩm tham chiếu hoặc còn danh mục con (409)', async () => {
    const { db, tx, service } = setup();
    db.category.findUnique.mockResolvedValueOnce({
      id: CHILD,
      parentId: ROOT,
      name: 'Con',
      slug: 'con',
      status: 'ACTIVE',
      _count: { children: 0, products: 3 },
    });
    await expect(service.remove(STAFF, CHILD)).rejects.toThrow(/3 sản phẩm/);

    db.category.findUnique.mockResolvedValueOnce({
      id: ROOT,
      parentId: null,
      name: 'Gốc',
      slug: 'goc',
      status: 'ACTIVE',
      _count: { children: 1, products: 0 },
    });
    await expect(service.remove(STAFF, ROOT)).rejects.toThrow(/danh mục con/);
    expect(tx.category.delete).not.toHaveBeenCalled();
  });

  it('chuyển danh mục đang có con thành cấp 2 → 400', async () => {
    const { db, service } = setup();
    db.category.findUnique.mockResolvedValueOnce({
      id: ROOT,
      parentId: null,
      name: 'Gốc',
      slug: 'goc',
      status: 'ACTIVE',
      _count: { children: 2 },
    });
    await expect(service.update(STAFF, ROOT, { parentId: CHILD })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('buildCategoryTree', () => {
  it('ghép cây 2 cấp, sắp theo tên tiếng Việt', () => {
    const tree = buildCategoryTree([
      { id: 'b', parentId: null, name: 'Bếp', slug: 'bep', status: 'ACTIVE' },
      { id: 'a', parentId: null, name: 'Áo', slug: 'ao', status: 'ACTIVE' },
      { id: 'b2', parentId: 'b', name: 'Nồi', slug: 'noi', status: 'ACTIVE' },
      { id: 'b1', parentId: 'b', name: 'Chén', slug: 'chen', status: 'ACTIVE' },
    ]);
    expect(tree.map((node) => [node.id, node.children.map((child) => child.id)])).toEqual([
      ['a', []],
      ['b', ['b1', 'b2']],
    ]);
  });
});
