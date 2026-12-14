/**
 * Seed dữ liệu — IDEMPOTENT (chạy lại nhiều lần không trùng).
 * Chạy: npx -w backend prisma db seed        (thêm dữ liệu demo: đặt SEED_DEMO=true trong backend/.env)
 *
 * SECURITY (BM-04):
 * - TỪ CHỐI chạy khi NODE_ENV=production (seed chứa tài khoản mẫu có đặc quyền).
 * - Dữ liệu lõi (luôn chạy): 4 Role CUSTOMER, SELLER, STAFF, ADMIN + Permission theo miền + RolePermission.
 * - Dữ liệu demo (CHỈ khi SEED_DEMO=true): 7 tài khoản mẫu (1 Admin, 1 Staff, 3 Seller, 2 Customer), voucher
 *   GREEN50, KHACHMOI, MOIBAN, XANH80 và danh mục sản phẩm minh hoạ trong prisma/data/products.json (5 danh mục, 4 shop, 4 loại chứng nhận,
 *   28 sản phẩm, lượt yêu thích của Customer mẫu) + kịch bản demo ở prisma/seed-demo.ts (3 hồ sơ shop, lịch sử
 *   đơn 14 ngày cho biểu đồ CO2e, số dư 1.240 điểm ghi qua sổ cái). Tài khoản mẫu đã tồn tại được GIỮ NGUYÊN (không đặt lại mật khẩu,
 *   trạng thái, vai trò). Sản phẩm mẫu được cập nhật theo file JSON, riêng TỒN KHO chỉ đặt khi tạo mới.
 * - Không in mật khẩu ra stdout (mật khẩu demo ghi trong README.md, chỉ dùng cho máy phát triển).
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { z } from 'zod';
import {
  CertificationVerificationStatus,
  GreenEvaluationStatus,
  PrismaClient,
  ProductStatus,
} from '../src/generated/prisma/client';
import { hashPassword } from '../src/common/utils/password.util';
import { lockProduct } from '../src/modules/shop-product/green-evaluation/green-evaluation.service';
import { computeGreenScore } from '../src/modules/shop-product/green-evaluation/green-score';
import { seedDemoScenario } from './seed-demo';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('Thiếu DATABASE_URL trong backend/.env');
}

const url = new URL(databaseUrl);
const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    allowPublicKeyRetrieval: true,
  }),
});

type RoleName = 'CUSTOMER' | 'SELLER' | 'STAFF' | 'ADMIN';

const ROLES: { name: RoleName; description: string }[] = [
  { name: 'CUSTOMER', description: 'Khách hàng mua sản phẩm xanh, tích điểm Green Point' },
  { name: 'SELLER', description: 'Người bán — quản lý shop, sản phẩm, đơn hàng của shop' },
  { name: 'STAFF', description: 'Nhân viên vận hành — kiểm duyệt shop, sản phẩm, đánh giá xanh' },
  { name: 'ADMIN', description: 'Quản trị viên — toàn quyền hệ thống' },
];

// permission_code = "<resource>:<action>"
const PERMISSIONS: { code: string; name: string; description?: string }[] = [
  // auth
  { code: 'auth:login', name: 'Đăng nhập' },
  { code: 'auth:logout', name: 'Đăng xuất' },
  { code: 'auth:view_profile', name: 'Xem hồ sơ cá nhân' },
  { code: 'auth:update_profile', name: 'Cập nhật hồ sơ cá nhân' },
  { code: 'auth:manage_users', name: 'Quản lý tài khoản người dùng' },
  // shop
  { code: 'shop:view', name: 'Xem shop' },
  { code: 'shop:create', name: 'Đăng ký mở shop' },
  { code: 'shop:update_own', name: 'Cập nhật shop của mình' },
  { code: 'shop:approve', name: 'Duyệt / từ chối shop' },
  // product
  { code: 'product:view', name: 'Xem sản phẩm' },
  { code: 'product:create', name: 'Tạo sản phẩm' },
  { code: 'product:update_own', name: 'Cập nhật sản phẩm của shop mình' },
  { code: 'product:delete_own', name: 'Xóa sản phẩm của shop mình' },
  { code: 'product:moderate', name: 'Kiểm duyệt sản phẩm' },
  // order
  { code: 'order:create', name: 'Đặt hàng' },
  { code: 'order:view_own', name: 'Xem đơn hàng của mình' },
  { code: 'order:cancel_own', name: 'Hủy đơn hàng của mình' },
  { code: 'order:manage_shop', name: 'Xử lý đơn hàng của shop' },
  { code: 'order:view_all', name: 'Xem toàn bộ đơn hàng' },
  // green_eval
  { code: 'green_eval:view', name: 'Xem đánh giá xanh' },
  { code: 'green_eval:submit', name: 'Nộp chứng nhận / hồ sơ đánh giá xanh' },
  { code: 'green_eval:review', name: 'Thẩm định đánh giá xanh' },
  // admin
  { code: 'admin:view_dashboard', name: 'Xem bảng điều khiển quản trị' },
  { code: 'admin:manage_roles', name: 'Quản lý vai trò và phân quyền' },
  { code: 'admin:view_audit_log', name: 'Xem nhật ký kiểm toán' },
  { code: 'admin:manage_settings', name: 'Cấu hình hệ thống' },
];

const BASE_PERMS = ['auth:login', 'auth:logout', 'auth:view_profile', 'auth:update_profile'];
const BROWSE_PERMS = ['shop:view', 'product:view', 'green_eval:view'];

const ROLE_PERMISSIONS: Record<RoleName, string[] | 'ALL'> = {
  CUSTOMER: [
    ...BASE_PERMS,
    ...BROWSE_PERMS,
    'order:create',
    'order:view_own',
    'order:cancel_own',
  ],
  SELLER: [
    ...BASE_PERMS,
    ...BROWSE_PERMS,
    'shop:create',
    'shop:update_own',
    'product:create',
    'product:update_own',
    'product:delete_own',
    'order:create',
    'order:view_own',
    'order:cancel_own',
    'order:manage_shop',
    'green_eval:submit',
  ],
  STAFF: [
    ...BASE_PERMS,
    ...BROWSE_PERMS,
    'shop:approve',
    'product:moderate',
    'order:view_all',
    'green_eval:review',
    'admin:view_dashboard',
  ],
  ADMIN: 'ALL',
};

// Mật khẩu mẫu đều thỏa chính sách: ≥8 ký tự, hoa, thường, số, ký tự đặc biệt
const SAMPLE_USERS: {
  email: string;
  fullName: string;
  phone: string;
  password: string;
  role: RoleName;
}[] = [
  { email: 'admin@greenshopping.vn', fullName: 'Quản trị viên', phone: '0900000001', password: 'Admin@123', role: 'ADMIN' },
  { email: 'staff@greenshopping.vn', fullName: 'Nhân viên vận hành', phone: '0900000002', password: 'Staff@123', role: 'STAFF' },
  { email: 'seller@greenshopping.vn', fullName: 'Người bán mẫu', phone: '0900000003', password: 'Seller@123', role: 'SELLER' },
  { email: 'customer@greenshopping.vn', fullName: 'Khách hàng mẫu', phone: '0900000004', password: 'Customer@123', role: 'CUSTOMER' },
  // Kịch bản demo (kế hoạch nước rút 3.2): 3 người bán cho 3 hồ sơ shop, 1 khách hàng mới 0 điểm.
  { email: 'seller2@greenshopping.vn', fullName: 'Người bán EcoLife', phone: '0900000005', password: 'Seller@123', role: 'SELLER' },
  { email: 'seller3@greenshopping.vn', fullName: 'Người bán GreenHome', phone: '0900000006', password: 'Seller@123', role: 'SELLER' },
  { email: 'customer2@greenshopping.vn', fullName: 'Khách hàng mới', phone: '0900000007', password: 'Customer@123', role: 'CUSTOMER' },
];

async function main(): Promise<void> {
  // SECURITY (BM-04): không bao giờ seed vào môi trường production
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Từ chối chạy seed khi NODE_ENV=production.');
  }

  // ===== Dữ liệu lõi — luôn chạy =====
  // 1) Roles
  const roleIds = new Map<RoleName, string>();
  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    });
    roleIds.set(r.name, role.id);
  }
  console.log(`✔ ${ROLES.length} role`);

  // 2) Permissions
  const permIds = new Map<string, string>();
  for (const p of PERMISSIONS) {
    const [resource, action] = p.code.split(':');
    const perm = await prisma.permission.upsert({
      where: { permissionCode: p.code },
      update: { name: p.name, resource, action, description: p.description ?? null },
      create: { permissionCode: p.code, name: p.name, resource, action, description: p.description ?? null },
    });
    permIds.set(p.code, perm.id);
  }
  console.log(`✔ ${PERMISSIONS.length} permission`);

  // 3) RolePermission
  let links = 0;
  for (const [roleName, perms] of Object.entries(ROLE_PERMISSIONS) as [RoleName, string[] | 'ALL'][]) {
    const codes = perms === 'ALL' ? [...permIds.keys()].filter((code) => code !== 'shop:create') : perms;
    const roleId = roleIds.get(roleName)!;
    for (const code of codes) {
      const permissionId = permIds.get(code);
      if (!permissionId) throw new Error(`Permission chưa khai báo: ${code}`);
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
      links++;
    }
  }
  console.log(`✔ ${links} role_permission`);

  // ===== Dữ liệu demo — chỉ khi bật tường minh =====
  if (process.env.SEED_DEMO !== 'true') {
    console.log('ℹ Bỏ qua tài khoản và dữ liệu mua sắm mẫu (đặt SEED_DEMO=true để tạo).');
    return;
  }
  await seedDemoAccounts(roleIds);
  await seedCatalog();
  await seedPromotions();
  await seedGreenCriteria();
  await seedGreenScoreExample();
  await seedDemoScenario(prisma);
}

/**
 * Bộ tiêu chí xanh mẫu (UC-20) — CHỈ tạo khi CSDL chưa có tiêu chí nào (không ghi đè phiên bản Admin đã công bố).
 * Tổng trọng số = 100; thay đổi sau này qua PUT /green-criteria (tạo rule_version mới).
 * Luồng nghiệp vụ và E2E KHÔNG phụ thuộc bộ mẫu này: thiếu bộ tiêu chí → GreenEvaluation INCOMPLETE kèm giải thích.
 */
const DEMO_GREEN_CRITERIA = [
  { code: 'RECYCLED_MATERIAL', name: 'Nguyên liệu tái chế / tái tạo', weight: 35, isRequired: true,
    description: 'Tỷ lệ nguyên liệu tái chế hoặc có nguồn gốc tái tạo được chứng minh bằng tài liệu kiểm định.' },
  { code: 'ECO_PACKAGING', name: 'Bao bì giảm nhựa, tái chế được', weight: 25, isRequired: false,
    description: 'Bao bì không dùng nhựa một lần hoặc có thể tái chế / phân hủy sinh học.' },
  { code: 'LOW_CARBON_PRODUCTION', name: 'Sản xuất phát thải thấp', weight: 20, isRequired: false,
    description: 'Báo cáo phát thải hoặc chứng nhận quy trình sản xuất tiết kiệm năng lượng.' },
  { code: 'DURABILITY_REPAIR', name: 'Độ bền và khả năng sửa chữa', weight: 20, isRequired: false,
    description: 'Bảo hành, linh kiện thay thế hoặc hướng dẫn sửa chữa kéo dài vòng đời sản phẩm.' },
];

async function seedGreenCriteria() {
  if (await prisma.greenCriterion.count()) {
    console.log('• Bộ tiêu chí xanh đã tồn tại, giữ nguyên');
    return;
  }
  const admin = await prisma.user.findUnique({ where: { email: 'admin@greenshopping.vn' }, select: { id: true } });
  const now = new Date();
  await prisma.greenCriterion.createMany({
    data: DEMO_GREEN_CRITERIA.map((criterion) => ({
      ...criterion,
      scoringRule: { type: 'BINARY_EVIDENCE' },
      ruleVersion: 1,
      isActive: true,
      effectiveFrom: now,
      updatedById: admin?.id ?? null,
    })),
  });
  console.log(`✔ Bộ tiêu chí xanh v1 (${DEMO_GREEN_CRITERIA.length} tiêu chí, tổng trọng số 100)`);
}

async function seedGreenScoreExample() {
  const productId = '1f6cf027-8a54-498a-89e9-f0fdc6e4b236'; // Bình giữ nhiệt inox 500ml
  const points: Record<string, number> = {
    RECYCLED_MATERIAL: 90,
    ECO_PACKAGING: 90,
    LOW_CARBON_PRODUCTION: 75,
    DURABILITY_REPAIR: 85,
  };
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await lockProduct(tx, productId);
    const product = await tx.product.findFirst({
      where: {
        id: productId,
        greenScore: 86,
        greenEvaluationStatus: 'PUBLISHED',
        greenEvaluations: { none: {} },
        greenEvidences: { none: {} },
      },
      select: {
        certifications: {
          where: { currentVersion: true },
          select: { certificateNumber: true, expiresAt: true, verificationStatus: true },
        },
      },
    });
    const certificate = product?.certifications[0];
    if (product?.certifications.length !== 1 || certificate?.certificateNumber !== 'DEMO-ISO14001-0001' ||
        certificate.verificationStatus !== 'APPROVED' || certificate.expiresAt <= now) return;

    const active = await tx.greenCriterion.findMany({ where: { isActive: true } });
    if (active.length !== DEMO_GREEN_CRITERIA.length || DEMO_GREEN_CRITERIA.some((expected) =>
      !active.some((row) => row.ruleVersion === 1 && row.code === expected.code &&
        Number(row.weight) === expected.weight && row.isRequired === expected.isRequired))) return;

    const criteria = active.map((item) => ({ ...item, weight: Number(item.weight) }));
    const validFrom = dateOnly(now.toISOString().slice(0, 10));
    const evidences = criteria.map((item) => ({
      id: randomUUID(),
      criterionCode: item.code,
      status: 'APPROVED' as const,
      verifiedScore: points[item.code],
      validFrom,
      validTo: certificate.expiresAt,
    }));
    const result = computeGreenScore(criteria, evidences, now);
    await tx.productGreenEvidence.createMany({
      data: criteria.map((item, index) => ({
        id: evidences[index].id,
        productId,
        criterionId: item.id,
        documentUrl: `https://example.com/demo/green-score/${item.code.toLowerCase()}`,
        source: 'Dữ liệu minh họa',
        description: 'Ví dụ tính điểm cho sản phẩm mẫu.',
        verificationStatus: 'APPROVED',
        verifiedScore: evidences[index].verifiedScore,
        validFrom,
        validTo: certificate.expiresAt,
        reviewedAt: now,
      })),
    });
    await tx.greenEvaluation.create({
      data: {
        productId,
        version: 1,
        score: result.score,
        status: result.status,
        explanation: `Dữ liệu minh họa. ${result.explanation}`,
        details: { create: result.details.map((detail) => ({
          criterionId: detail.criterionId,
          score: detail.score,
          weightSnapshot: detail.weight,
          result: detail.result,
          evidenceId: detail.evidenceId,
          explanation: detail.explanation,
        })) },
      },
    });
    await tx.product.update({ where: { id: productId }, data: {
      greenScore: result.score,
      greenEvaluationStatus: result.status,
    } });
  });
}

/**
 * 4) Tài khoản mẫu + UserRole + GreenPointAccount (số dư 0) — chỉ TẠO MỚI, không ghi đè tài khoản đã có.
 * Số dư 1.240 điểm của customer@ được ghi qua sổ cái (ADJUST đầu kỳ + EARN của đơn lịch sử) ở seed-demo.ts.
 */
async function seedDemoAccounts(roleIds: Map<RoleName, string>) {
  for (const u of SAMPLE_USERS) {
    const existing = await prisma.user.findUnique({ where: { email: u.email }, select: { id: true } });
    if (existing) {
      // Không đặt lại mật khẩu/ACTIVE/vai trò → không tái kích hoạt tài khoản mẫu đã bị khóa hay hạ quyền
      console.log(`• ${u.role.padEnd(8)} ${u.email} (đã tồn tại, giữ nguyên)`);
      continue;
    }
    await prisma.user.create({
      data: {
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        passwordHash: await hashPassword(u.password),
        status: 'ACTIVE',
        roles: { create: { roleId: roleIds.get(u.role)! } },
        greenPointAccount: { create: { balance: 0n } },
      },
    });
    // Không in mật khẩu ra stdout (log CI/terminal dùng chung có thể bị lưu lại)
    console.log(`✔ ${u.role.padEnd(8)} ${u.email}`);
  }
}

// ===== Danh mục sản phẩm minh hoạ (prisma/data/products.json) =====
// Kiểm tra cấu trúc file trước khi ghi: sai một trường → dừng seed, không ghi dở dang.
const isoDate = z.iso.date();
const catalogSchema = z.object({
  categories: z.array(z.object({ slug: z.string().min(1).max(180), name: z.string().min(1).max(150) })),
  shops: z.array(
    z.object({
      id: z.uuidv4(),
      slug: z.string().min(1).max(220),
      name: z.string().min(1).max(150),
      description: z.string(),
      logoUrl: z.url(),
      brandColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
      rating: z.number().min(0).max(5),
      shippingFee: z.number().int().min(0),
      /** Tỉnh/thành gửi hàng (ước lượng CO2e). */
      province: z.string().min(1).max(100).optional(),
      /** Email chủ shop khi TẠO MỚI shop (mặc định seller@); không đổi chủ shop đã có. */
      owner: z.email().optional(),
    }),
  ),
  certifications: z.array(
    z.object({
      id: z.uuidv4(),
      code: z.string().min(1).max(100),
      name: z.string().min(1).max(150),
      issuer: z.string().min(1).max(200),
      description: z.string(),
    }),
  ),
  products: z.array(
    z.object({
      // AddCartItemDto chỉ nhận UUID v4 → id sản phẩm mẫu phải là v4 mới thêm được vào giỏ
      id: z.uuidv4(),
      shop: z.string(),
      category: z.string(),
      name: z.string().min(1).max(150),
      description: z.string().min(1),
      price: z.number().int().min(0),
      stock: z.number().int().min(0),
      weightGrams: z.number().int().min(1).max(1_000_000).optional(),
      status: z.enum(ProductStatus),
      createdAt: z.iso.datetime(),
      greenScore: z.number().min(0).max(100).nullable(),
      greenEvaluationStatus: z.enum(GreenEvaluationStatus).nullable(),
      favoriteCountBase: z.number().int().min(0),
      images: z.array(z.string().min(1).max(500)).min(1),
      certifications: z.array(
        z.object({
          code: z.string(),
          status: z.enum(CertificationVerificationStatus),
          certificateNumber: z.string().min(1).max(150),
          issuedAt: isoDate,
          expiresAt: isoDate,
          documentUrl: z.url(),
          reviewNote: z.string().nullable(),
        }),
      ),
    }),
  ),
  favorites: z.array(z.object({ email: z.email(), productIds: z.array(z.uuidv4()) })),
});

/** File JSON nằm ở prisma/data; seed chạy từ dist/seed/prisma (bản biên dịch) hoặc prisma/ (ts trực tiếp). */
function loadCatalog() {
  const candidates = [
    join(__dirname, 'data', 'products.json'),
    join(__dirname, '..', '..', '..', 'prisma', 'data', 'products.json'),
  ];
  const file = candidates.find((path) => existsSync(path));
  if (!file) throw new Error('Không tìm thấy prisma/data/products.json');
  return catalogSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
}

function lookup<T>(map: Map<string, T>, key: string, kind: string): T {
  const value = map.get(key);
  if (value === undefined) throw new Error(`products.json tham chiếu ${kind} chưa khai báo: ${key}`);
  return value;
}

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
const DAY_MS = 86_400_000;

async function seedCatalog() {
  const catalog = loadCatalog();
  const seller = await prisma.user.findUniqueOrThrow({ where: { email: 'seller@greenshopping.vn' } });
  const staff = await prisma.user.findUnique({ where: { email: 'staff@greenshopping.vn' }, select: { id: true } });

  // 1) Danh mục — khóa tự nhiên: slug (UNIQUE)
  const categoryIds = new Map<string, string>();
  for (const category of catalog.categories) {
    const row = await prisma.category.upsert({
      where: { slug: category.slug },
      create: { ...category, status: 'ACTIVE' },
      update: { name: category.name, status: 'ACTIVE' },
    });
    categoryIds.set(category.slug, row.id);
  }

  // 2) Cửa hàng — id cố định (2 shop cũ giữ id → đơn hàng/giỏ hàng cũ vẫn trỏ đúng)
  const shopIds = new Map<string, string>();
  for (const { id, owner, ...shop } of catalog.shops) {
    const data = { ...shop, status: 'ACTIVE' as const, verifiedAt: new Date('2026-01-15T02:00:00.000Z') };
    const ownerId = owner
      ? ((await prisma.user.findUnique({ where: { email: owner }, select: { id: true } }))?.id ?? seller.id)
      : seller.id;
    await prisma.shop.upsert({ where: { id }, create: { id, ownerId, ...data }, update: data });
    shopIds.set(shop.slug, id);
  }

  // 3) Loại chứng nhận — id cố định, standard_code = mã hiển thị trên nhãn
  const certificationIds = new Map<string, string>();
  for (const { id, code, ...certification } of catalog.certifications) {
    const data = { ...certification, standardCode: code };
    await prisma.certification.upsert({ where: { id }, create: { id, ...data }, update: data });
    certificationIds.set(code, id);
  }

  // 4) Sản phẩm + ảnh + chứng nhận
  for (const product of catalog.products) {
    const data = {
      shopId: lookup(shopIds, product.shop, 'shop'),
      categoryId: lookup(categoryIds, product.category, 'danh mục'),
      name: product.name,
      description: product.description,
      price: product.price,
      status: product.status,
      createdAt: new Date(product.createdAt),
    };
    // Tồn kho, khối lượng và điểm đã kiểm duyệt được giữ khi chạy lại seed.
    await prisma.product.upsert({
      where: { id: product.id },
      create: {
        id: product.id,
        ...data,
        stock: product.stock,
        weightGrams: product.weightGrams,
        greenScore: product.greenScore,
        greenEvaluationStatus: product.greenEvaluationStatus,
      },
      update: data,
    });
    // Bổ sung khối lượng còn thiếu (giao xanh, CO2e) nhưng không ghi đè khối lượng người bán đã khai báo.
    if (product.weightGrams !== undefined) {
      await prisma.product.updateMany({
        where: { id: product.id, weightGrams: null },
        data: { weightGrams: product.weightGrams },
      });
    }

    for (const [sortOrder, imageUrl] of product.images.entries()) {
      await prisma.productImage.upsert({
        where: { productId_sortOrder: { productId: product.id, sortOrder } },
        create: { productId: product.id, sortOrder, imageUrl },
        update: { imageUrl },
      });
    }
    await prisma.productImage.deleteMany({
      where: { productId: product.id, sortOrder: { gte: product.images.length } },
    });

    const existingCertifications = await prisma.productCertification.findMany({
      where: { productId: product.id },
      select: { certificationId: true },
      distinct: ['certificationId'],
    });
    const existingTypes = new Set(existingCertifications.map(({ certificationId }) => certificationId));
    for (const certification of product.certifications) {
      const certificationId = lookup(certificationIds, certification.code, 'chứng nhận');
      // Chỉ tạo chứng nhận mẫu còn thiếu. Chạy seed lại không thay hồ sơ đã nộp hoặc đã duyệt.
      if (existingTypes.has(certificationId)) continue;
      const issuedAt = dateOnly(certification.issuedAt);
      const reviewed = certification.status === 'APPROVED' || certification.status === 'REJECTED';
      const certificationData = {
        certificateNumber: certification.certificateNumber,
        issuedAt,
        expiresAt: dateOnly(certification.expiresAt),
        documentUrl: certification.documentUrl,
        verificationStatus: certification.status,
        verifiedById: reviewed ? (staff?.id ?? null) : null,
        verifiedAt: reviewed ? new Date(issuedAt.getTime() + 3 * DAY_MS) : null,
        submittedAt: issuedAt,
        reviewNote: certification.reviewNote,
      };
      await prisma.productCertification.upsert({
        where: {
          productId_certificationId_versionNo: { productId: product.id, certificationId, versionNo: 1 },
        },
        create: { productId: product.id, certificationId, versionNo: 1, ...certificationData },
        update: {},
      });
    }
  }

  // 5) Yêu thích của tài khoản mẫu (khóa chính user_id + product_id)
  let favorites = 0;
  for (const entry of catalog.favorites) {
    const user = await prisma.user.findUnique({ where: { email: entry.email }, select: { id: true } });
    if (!user) continue;
    for (const productId of entry.productIds) {
      await prisma.productFavorite.upsert({
        where: { userId_productId: { userId: user.id, productId } },
        create: { userId: user.id, productId },
        update: {},
      });
      favorites++;
    }
  }

  // 6) favoriteCount = lượt thích giả lập (favoriteCountBase) + bản ghi product_favorite thật.
  //    Tính lại mỗi lần chạy → khớp với bảng product_favorite kể cả khi người dùng đã thả/bỏ tim.
  const counts = await prisma.productFavorite.groupBy({
    by: ['productId'],
    where: { productId: { in: catalog.products.map((product) => product.id) } },
    _count: { _all: true },
  });
  const real = new Map(counts.map((row) => [row.productId, row._count._all]));
  for (const product of catalog.products) {
    await prisma.product.update({
      where: { id: product.id },
      data: { favoriteCount: product.favoriteCountBase + (real.get(product.id) ?? 0) },
    });
  }

  const visible = catalog.products.filter((product) => product.status === 'ACTIVE').length;
  console.log(
    `✔ ${catalog.categories.length} danh mục, ${catalog.shops.length} shop, ${catalog.certifications.length} loại chứng nhận`,
  );
  console.log(
    `✔ ${catalog.products.length} sản phẩm (${visible} ACTIVE, ${catalog.products.length - visible} ẩn/chờ duyệt), ${favorites} lượt yêu thích mẫu`,
  );
}

async function seedPromotions() {
  const vouchers = [
    { code: 'GREEN50', name: 'Giảm 50.000 ₫ cho đơn từ 500.000 ₫', eligibility: 'ALL', value: 50_000, minSubtotal: 500_000 },
    { code: 'KHACHMOI', name: 'Chào bạn mới', eligibility: 'NEW_CUSTOMER', value: 20_000, minSubtotal: 100_000 },
    { code: 'MOIBAN', name: 'Cảm ơn bạn đã giới thiệu', eligibility: 'REFERRER', value: 30_000, minSubtotal: 150_000 },
    { code: 'XANH80', name: 'Ưu đãi sản phẩm xanh', eligibility: 'ALL', value: 25_000, minSubtotal: 100_000, minGreenScore: 80 },
  ] as const;
  for (const voucher of vouchers) {
    await prisma.promotion.upsert({
      where: { code: voucher.code },
      update: {},
      create: {
        ...voucher,
        type: 'FIXED',
        startsAt: new Date('2026-01-01T00:00:00.000Z'),
        endsAt: new Date('2030-01-01T00:00:00.000Z'),
      },
    });
  }
}

main()
  .catch((e) => {
    console.error('✘ Seed thất bại:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
