// Sinh ERD (Mermaid) + từ điển dữ liệu từ schema Prisma THẬT (backend/prisma/schema/*.prisma) cho mục 3.4 báo cáo.
// Chạy: node backend/scripts/generate-data-dictionary.mjs  → ghi docs/report/ERD_TU_DIEN_DU_LIEU.md
// Chạy lại sau mỗi lần đổi schema. Chú thích `///` được bổ sung bằng quy tắc từ ứng dụng và migration SQL.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const schemaDir = join(root, 'backend', 'prisma', 'schema');
const output = join(root, 'docs', 'report', 'ERD_TU_DIEN_DU_LIEU.md');

const DOMAINS = {
  'auth-user.prisma': 'Tài khoản & phân quyền',
  'shop-product.prisma': 'Shop, sản phẩm & kiểm duyệt xanh',
  'cart-order.prisma': 'Giỏ hàng, đơn hàng & bao bì',
  'payment-refund.prisma': 'Thanh toán & hoàn tiền',
  'shipment-carbon.prisma': 'Vận chuyển & Carbon',
  'green-coins.prisma': 'Green Coins',
  'promotion.prisma': 'Khuyến mãi',
};

// Diễn giải các quy tắc không suy ra được từ kiểu cột, theo tên vật lý trong MySQL.
const NOTES = {
  user: {
    referral_code: 'Mã mời riêng gồm 12 ký tự thập lục phân. Khi thêm cột, hệ thống sinh mã cả cho tài khoản cũ.',
  },
  notification_state: {
    user_id: 'Tài khoản sở hữu mốc đã xem. Mỗi tài khoản có tối đa một dòng.',
    seen_at: 'Thời điểm của tin mới nhất người dùng đã xem. Tin có thời điểm sau mốc này là tin chưa đọc.',
  },
  pending_registration: {
    pending_registration_id: 'Mã lần đăng ký. Trình duyệt gửi kèm khi xác thực hoặc gửi lại mã.',
    email: 'Địa chỉ nhận mã. Không đặt UNIQUE vì đăng ký chưa xác thực không giữ chỗ email.',
    phone: 'Số điện thoại đã chuẩn hóa. Không đặt UNIQUE vì đăng ký chưa xác thực không giữ chỗ số điện thoại.',
    password_hash: 'Hash bcrypt, chép sang `user` khi xác thực xong.',
    inviter_id: 'Chủ mã mời, nếu người đăng ký nhập mã hợp lệ.',
    code_hash: 'HMAC-SHA256 của mã 6 số gắn với lần đăng ký này. Không lưu mã gốc.',
    code_sent_at: 'Lần gửi mã gần nhất. Mã có hiệu lực 10 phút, gửi lại sau 60 giây.',
    send_count: 'Số email đã gửi cho lần đăng ký này. Tổng theo địa chỉ email không quá 5 trong 1 giờ.',
    failed_attempts: 'Số lượt đã nhập với mã hiện tại, tối đa 5. Gửi mã mới thì tính lại từ 0.',
    created_at: 'Thời điểm gửi form. Sau 1 giờ, đăng ký chờ hết hiệu lực và được dọn.',
  },
  product_image: {
    image_url: 'Với ảnh tải lên, cột này lưu đường dẫn `/api/product-images/{image_file_id}`. Liên kết dùng URL, không có khóa ngoại tới tệp.',
  },
  product_image_file: {
    image_file_id: 'Mã tệp mới cho mỗi lần tải ảnh lên.',
    uploaded_by: 'Tài khoản của người bán tải ảnh lên.',
    mime: 'Định dạng xác định từ nội dung tệp, chỉ nhận image/jpeg, image/png hoặc image/webp.',
    byte_size: 'Kích thước từ 1 đến 5.242.880 byte (5 MiB).',
    data: 'Dữ liệu nhị phân của ảnh.',
    created_at: 'Thời điểm tải ảnh lên.',
  },
  master_order: {
    voucher_code: 'Mã voucher tại thời điểm đặt hàng. Hệ thống đếm lượt dùng trong `promotion_redemption`.',
  },
  promotion: {
    promotion_id: 'Mã định danh chương trình ưu đãi.',
    code: 'Mã voucher người mua nhập khi thanh toán.',
    name: 'Tên hiển thị của chương trình.',
    type: 'FIXED giảm số tiền cố định. PERCENT giảm theo tỷ lệ phần trăm.',
    value: 'Số đồng hoặc tỷ lệ phần trăm tùy theo loại ưu đãi.',
    min_subtotal: 'Tiền hàng tối thiểu tính bằng đồng, chưa gồm phí giao.',
    max_discount: 'Mức giảm tối đa tính bằng đồng. NULL nếu không đặt trần riêng.',
    starts_at: 'Thời điểm bắt đầu áp dụng, tính cả mốc này.',
    ends_at: 'Thời điểm ngừng áp dụng, phải sau thời điểm bắt đầu.',
    active: 'Admin có thể ngừng áp dụng voucher trước hạn.',
    eligibility: 'ALL dành cho mọi tài khoản. NEW_CUSTOMER yêu cầu chưa có đơn tổng nào còn hiệu lực. REFERRER yêu cầu người mời đạt số lượt mời hợp lệ.',
    min_referrals: 'Số bạn tối thiểu đã đạt QUALIFIED, lớn hơn 0. Chỉ xét với REFERRER.',
    per_user_limit: 'Số lượt APPLIED tối đa của một tài khoản đối với voucher này, lớn hơn 0.',
    min_green_score: 'Ngưỡng từ 0 đến 100. Ít nhất một sản phẩm đã chọn phải có Green Score công khai đạt ngưỡng. NULL nếu bỏ điều kiện này.',
    activated_at: 'Lần gần nhất Admin bật lại voucher đang tắt. Chuông thông báo báo lại voucher từ mốc này. NULL nếu chưa từng bật lại.',
  },
  referral: {
    referral_id: 'Mã định danh lời mời.',
    inviter_id: 'Tài khoản sở hữu mã mời. Một người có thể mời nhiều bạn.',
    invitee_id: 'Tài khoản đăng ký bằng mã mời. Mỗi người chỉ được mời một lần và không thể tự mời.',
    status: 'PENDING khi đăng ký. Lần đầu người được mời có đơn con giao thành công, lời mời chuyển sang QUALIFIED.',
    created_at: 'Thời điểm ghi nhận lời mời khi đăng ký.',
    qualified_at: 'Thời điểm lời mời đủ điều kiện. NULL khi còn chờ.',
  },
  promotion_redemption: {
    redemption_id: 'Mã định danh lượt dùng voucher.',
    promotion_id: 'Chương trình ưu đãi đã áp dụng.',
    user_id: 'Tài khoản sử dụng voucher.',
    master_order_id: 'Đơn tổng sử dụng voucher. Mỗi đơn tổng có tối đa một lượt dùng.',
    status: 'Chỉ APPLIED được tính vào hạn mức. Hủy một phần đơn vẫn giữ lượt dùng.',
    created_at: 'Thời điểm áp dụng voucher khi đặt hàng.',
    released_at: 'Thời điểm chuyển sang RELEASED khi hủy toàn bộ đơn, kể cả khi thanh toán trực tuyến thất bại hoặc hết hạn. NULL nếu lượt vẫn được tính.',
  },
};

const SCALARS = new Set(['String', 'Int', 'BigInt', 'Boolean', 'DateTime', 'Decimal', 'Json', 'Bytes', 'Float']);
const DEFAULT_DB_TYPE = {
  String: 'VARCHAR(191)',
  Int: 'INT',
  BigInt: 'BIGINT',
  Boolean: 'BOOLEAN',
  DateTime: 'DATETIME(3)',
  Decimal: 'DECIMAL(65,30)',
  Json: 'JSON',
  Bytes: 'LONGBLOB',
  Float: 'DOUBLE',
};

function nativeType(attrs) {
  const match = /@db\.(\w+)(?:\(([^)]*)\))?/.exec(attrs);
  if (!match) return null;
  const [, name, args] = match;
  const special = { UnsignedInt: 'INT UNSIGNED', UnsignedTinyInt: 'TINYINT UNSIGNED', LongBlob: 'LONGBLOB' };
  if (special[name]) return special[name];
  return `${name.toUpperCase()}${args ? `(${args.replace(/\s+/g, '')})` : ''}`;
}

function sqlAction(action) {
  return action.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
}

function defaultConstraint(attrs) {
  // dbgenerated có thể chứa lời gọi hàm lồng nhau như HEX(RANDOM_BYTES(6)).
  const generated = /@default\(dbgenerated\("([^"]+)"\)\)/.exec(attrs)?.[1];
  if (generated) return `DEFAULT ${generated}`;
  const fallback = /@default\(((?:[^()]|\([^)]*\))*)\)/.exec(attrs)?.[1];
  if (!fallback) return null;
  if (fallback === 'autoincrement()') return 'AUTO_INCREMENT';
  const value = { 'uuid()': 'UUID (ứng dụng)', 'now()': 'CURRENT_TIMESTAMP' }[fallback] ?? fallback;
  return `DEFAULT ${value}`;
}

function parse() {
  const enums = new Map();
  const models = [];
  for (const file of readdirSync(schemaDir).filter((name) => name.endsWith('.prisma')).sort()) {
    const lines = readFileSync(join(schemaDir, file), 'utf8').split(/\r?\n/);
    let docs = [];
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index].trim();
      if (line.startsWith('///')) {
        docs.push(line.slice(3).trim());
        continue;
      }
      const enumMatch = /^enum (\w+) \{/.exec(line);
      if (enumMatch) {
        const values = [];
        while (!lines[++index].trim().startsWith('}')) {
          const value = lines[index].trim();
          if (value && !value.startsWith('//')) values.push(value.split(/\s/)[0]);
        }
        enums.set(enumMatch[1], values);
        docs = [];
        continue;
      }
      const modelMatch = /^model (\w+) \{/.exec(line);
      if (!modelMatch) {
        if (!line.startsWith('//')) docs = [];
        continue;
      }
      const model = { name: modelMatch[1], file, doc: docs.join(' '), table: modelMatch[1], fields: [], block: [] };
      docs = [];
      let fieldDocs = [];
      while (!(lines[++index].trim() === '}')) {
        const raw = lines[index].trim();
        if (!raw) continue;
        if (raw.startsWith('///')) {
          fieldDocs.push(raw.slice(3).trim());
          continue;
        }
        if (raw.startsWith('//')) continue;
        if (raw.startsWith('@@')) {
          const map = /^@@map\("([^"]+)"\)/.exec(raw);
          if (map) model.table = map[1];
          else model.block.push(raw);
          continue;
        }
        const fieldMatch = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(raw);
        if (!fieldMatch) continue;
        const [, name, type, list, optional, rest] = fieldMatch;
        const attrs = rest.replace(/\s\/\/.*$/, '');
        model.fields.push({ name, type, list: !!list, optional: !!optional, attrs, doc: fieldDocs.join(' ') });
        fieldDocs = [];
      }
      models.push(model);
    }
  }
  return { enums, models };
}

function describe({ enums, models }) {
  const byName = new Map(models.map((model) => [model.name, model]));
  for (const model of models) {
    const columnOf = (fieldName) => {
      const field = model.fields.find((item) => item.name === fieldName);
      return (field && /@map\("([^"]+)"\)/.exec(field.attrs)?.[1]) ?? fieldName;
    };
    const compositeId = model.block.map((attr) => /^@@id\(\[([^\]]+)\]/.exec(attr)).find(Boolean);
    const idFields = new Set(compositeId ? compositeId[1].split(',').map((name) => name.trim()) : []);
    const uniqueKeys = model.block
      .map((attr) => /^@@unique\(\[([^\]]+)\]/.exec(attr)?.[1])
      .filter(Boolean)
      .map((names) => names.split(',').map((name) => name.trim()));
    if (idFields.size) uniqueKeys.push([...idFields]);
    for (const field of model.fields) {
      if (/@(?:unique|id)\b/.test(field.attrs)) uniqueKeys.push([field.name]);
    }
    const foreignKeys = new Map();
    model.relations = [];
    for (const field of model.fields) {
      const relation = /@relation\(([^)]*)\)/.exec(field.attrs);
      if (!byName.has(field.type) || !relation) continue;
      const fields = /fields:\s*\[([^\]]+)\]/.exec(relation[1]);
      const references = /references:\s*\[([^\]]+)\]/.exec(relation[1]);
      if (!fields || !references) continue;
      const onDelete = sqlAction(/onDelete:\s*(\w+)/.exec(relation[1])?.[1] ?? (field.optional ? 'SetNull' : 'Restrict'));
      const onUpdate = sqlAction(/onUpdate:\s*(\w+)/.exec(relation[1])?.[1] ?? 'Cascade');
      const target = byName.get(field.type);
      const localNames = fields[1].split(',').map((name) => name.trim());
      localNames.forEach((local, position) => {
        const remote = references[1].split(',')[position].trim();
        const remoteField = target.fields.find((item) => item.name === remote);
        const remoteColumn = (remoteField && /@map\("([^"]+)"\)/.exec(remoteField.attrs)?.[1]) ?? remote;
        foreignKeys.set(local, `FK → ${target.table}(${remoteColumn}) ON DELETE ${onDelete} ON UPDATE ${onUpdate}`);
      });
      // Một FK là duy nhất khi chính nó chứa trọn một khóa, không chỉ là thành phần của khóa ghép.
      const unique = uniqueKeys.some((key) => key.every((name) => localNames.includes(name)));
      model.relations.push({ target: field.type, optional: field.optional, unique, fields: localNames.map(columnOf).join(', ') });
    }
    model.columns = model.fields
      .filter((field) => SCALARS.has(field.type) || enums.has(field.type))
      .map((field) => {
        const column = /@map\("([^"]+)"\)/.exec(field.attrs)?.[1] ?? field.name;
        const type = enums.has(field.type)
          ? `ENUM(${enums.get(field.type).join(', ')})`
          : (nativeType(field.attrs) ?? DEFAULT_DB_TYPE[field.type]);
        const keys = [];
        if (/@id\b/.test(field.attrs) || idFields.has(field.name)) keys.push('PK');
        if (foreignKeys.has(field.name)) keys.push('FK');
        if (!keys.includes('PK') && uniqueKeys.some((key) => key.length === 1 && key[0] === field.name)) keys.push('UK');
        const constraints = [];
        if (keys.includes('PK')) constraints.push('PK');
        if (foreignKeys.has(field.name)) constraints.push(foreignKeys.get(field.name));
        if (keys.includes('UK')) constraints.push('UNIQUE');
        constraints.push(field.optional ? 'NULL' : 'NOT NULL');
        const fallback = defaultConstraint(field.attrs);
        if (fallback) constraints.push(fallback);
        if (/@updatedAt/.test(field.attrs)) constraints.push('tự cập nhật khi sửa');
        const doc = NOTES[model.table]?.[column] ?? field.doc;
        return { column, type, keys, constraints: constraints.join(', '), doc };
      });
    model.composite = model.block
      .filter((attr) => attr.startsWith('@@unique') || attr.startsWith('@@id') || attr.startsWith('@@index'))
      .map((attr) => {
        const kind = attr.startsWith('@@unique') ? 'UNIQUE' : attr.startsWith('@@id') ? 'PK' : 'INDEX';
        const names = /\[([^\]]+)\]/.exec(attr)[1].split(',').map((name) => columnOf(name.trim()));
        return `${kind}(${names.join(', ')})`;
      });
  }
  return models;
}

function mermaid(models, file) {
  const own = models.filter((model) => model.file === file);
  const ownNames = new Set(own.map((model) => model.name));
  const lines = ['```mermaid', 'erDiagram'];
  for (const model of own) {
    lines.push(`  ${model.table} {`);
    for (const column of model.columns) {
      const key = column.keys.length ? ` ${column.keys.join(', ')}` : '';
      const type = column.type.startsWith('ENUM') ? 'ENUM' : column.type.replace(/[(),\s]+/g, '_').replace(/_$/, '');
      lines.push(`    ${type} ${column.column}${key}`);
    }
    lines.push('  }');
  }
  const tableOf = new Map(models.map((model) => [model.name, model.table]));
  for (const model of models) {
    for (const relation of model.relations) {
      if (!ownNames.has(model.name) && !ownNames.has(relation.target)) continue;
      const one = relation.optional ? '|o' : '||';
      const children = relation.unique ? 'o|' : 'o{';
      lines.push(`  ${tableOf.get(relation.target)} ${one}--${children} ${model.table} : "${relation.fields}"`);
    }
  }
  lines.push('```');
  return lines.join('\n');
}

const parsed = parse();
const models = describe(parsed);
const columnCount = models.reduce((sum, model) => sum + model.columns.length, 0);
const relationCount = models.reduce((sum, model) => sum + model.relations.length, 0);
const out = [];
out.push('# Phụ lục mục 3.4 — ERD và từ điển dữ liệu sinh từ schema Prisma');
out.push('');
out.push('> Chạy `node backend/scripts/generate-data-dictionary.mjs` để cập nhật từ `backend/prisma/schema/*.prisma`.');
out.push('> Mô tả lấy từ chú thích `///` và phần giải thích nghiệp vụ trong chương trình sinh tài liệu.');
out.push('');
out.push(`Cơ sở dữ liệu MySQL có **${models.length} bảng**, **${columnCount} cột** và **${relationCount} khóa ngoại** thuộc ${Object.keys(DOMAINS).length} miền nghiệp vụ.`);
out.push('Bảng quản lý migration của Prisma được loại khỏi thống kê. Khóa ngoại nối hai miền xuất hiện trên cả hai sơ đồ và chỉ được đếm một lần.');
out.push('');
out.push('Trong sơ đồ, PK là khóa chính, FK là khóa ngoại và UK là khóa duy nhất. Nhãn trên mỗi đường nối là tên cột khóa ngoại.');
out.push('Các khóa ghép và chỉ mục được liệt kê dưới bảng tương ứng.');
out.push('');
out.push('| Miền | Bảng |');
out.push('|---|---|');
for (const [file, title] of Object.entries(DOMAINS)) {
  out.push(`| ${title} | ${models.filter((model) => model.file === file).map((model) => `\`${model.table}\``).join(', ')} |`);
}
out.push('');
let section = 0;
for (const [file, title] of Object.entries(DOMAINS)) {
  section++;
  out.push(`## ${section}. ${title}`);
  out.push('');
  out.push(mermaid(models, file));
  out.push('');
  for (const model of models.filter((item) => item.file === file)) {
    out.push(`### Bảng \`${model.table}\` (model ${model.name})`);
    out.push('');
    if (model.doc) out.push(`${model.doc}`, '');
    out.push('| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |');
    out.push('|---|---|---|---|');
    for (const column of model.columns) {
      out.push(`| \`${column.column}\` | ${column.type} | ${column.constraints} | ${column.doc.replace(/\|/g, '\\|')} |`);
    }
    if (model.composite.length) out.push('', ...model.composite.map((item) => `- \`${item}\``));
    out.push('');
  }
}
out.push('## Ràng buộc bổ sung trong MySQL');
out.push('');
out.push('Các tệp [migration SQL](../../backend/prisma/migrations) khai báo thêm các ràng buộc `CHECK`. Những ràng buộc liên quan đến ảnh và khuyến mãi gồm các nhóm sau.');
out.push('');
out.push('- [Tệp ảnh](../../backend/prisma/migrations/20261212090000_product_image_upload/migration.sql) chỉ nhận JPEG, PNG hoặc WebP và có kích thước từ 1 byte đến 5 MiB.');
out.push('- [Thời hạn và tỷ lệ giảm](../../backend/prisma/migrations/20261125120000_commerce_check_constraints/migration.sql) yêu cầu `ends_at > starts_at` và `value` trong khoảng 0–100 với loại PERCENT.');
out.push('- [Lời mời và lượt dùng](../../backend/prisma/migrations/20261213120000_account_vouchers/migration.sql) yêu cầu `inviter_id <> invitee_id`, `min_referrals > 0` và `per_user_limit > 0`.');
out.push('- [Ngưỡng Green Score](../../backend/prisma/migrations/20261214090000_promotion_green_score/migration.sql) cho phép `min_green_score` bằng NULL hoặc nằm trong khoảng 0–100, kể cả hai đầu mút.');
writeFileSync(output, `${out.join('\n')}\n`);
console.log(`Đã ghi ${output} (${models.length} bảng)`);
