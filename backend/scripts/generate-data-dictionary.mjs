// Sinh ERD (Mermaid) + từ điển dữ liệu từ schema Prisma THẬT (backend/prisma/schema/*.prisma) cho mục 3.4 báo cáo.
// Chạy: node backend/scripts/generate-data-dictionary.mjs  → ghi docs/report/ERD_TU_DIEN_DU_LIEU.md
// Chạy lại sau mỗi lần đổi schema để báo cáo luôn khớp mã nguồn. Mô tả cột lấy từ chú thích `///` trong schema.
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
    const singleUniques = new Set(
      model.block
        .map((attr) => /^@@unique\(\[(\w+)\]/.exec(attr)?.[1])
        .filter(Boolean),
    );
    const foreignKeys = new Map();
    model.relations = [];
    for (const field of model.fields) {
      const relation = /@relation\(([^)]*)\)/.exec(field.attrs);
      if (!byName.has(field.type) || !relation) continue;
      const fields = /fields:\s*\[([^\]]+)\]/.exec(relation[1]);
      const references = /references:\s*\[([^\]]+)\]/.exec(relation[1]);
      if (!fields || !references) continue;
      const onDelete = /onDelete:\s*(\w+)/.exec(relation[1])?.[1] ?? 'Restrict';
      const target = byName.get(field.type);
      fields[1].split(',').forEach((local, position) => {
        const remote = references[1].split(',')[position].trim();
        const remoteField = target.fields.find((item) => item.name === remote);
        const remoteColumn = (remoteField && /@map\("([^"]+)"\)/.exec(remoteField.attrs)?.[1]) ?? remote;
        foreignKeys.set(local.trim(), `FK → ${target.table}(${remoteColumn}) ON DELETE ${onDelete.toUpperCase()}`);
      });
      model.relations.push({ target: field.type, optional: field.optional, fields: fields[1].trim() });
    }
    model.columns = model.fields
      .filter((field) => SCALARS.has(field.type) || enums.has(field.type))
      .map((field) => {
        const column = /@map\("([^"]+)"\)/.exec(field.attrs)?.[1] ?? field.name;
        const type = enums.has(field.type)
          ? `ENUM(${enums.get(field.type).join(', ')})`
          : (nativeType(field.attrs) ?? DEFAULT_DB_TYPE[field.type]);
        const constraints = [];
        if (/@id\b/.test(field.attrs) || idFields.has(field.name)) constraints.push('PK');
        if (foreignKeys.has(field.name)) constraints.push(foreignKeys.get(field.name));
        if (/@unique\b/.test(field.attrs) || singleUniques.has(field.name)) constraints.push('UNIQUE');
        constraints.push(field.optional ? 'NULL' : 'NOT NULL');
        const fallback = /@default\(((?:[^()]|\([^)]*\))*)\)/.exec(field.attrs)?.[1];
        if (fallback) {
          const value = { 'uuid()': 'UUID (ứng dụng)', 'now()': 'CURRENT_TIMESTAMP', 'autoincrement()': 'AUTO_INCREMENT' }[fallback] ?? fallback;
          constraints.push(`DEFAULT ${value}`);
        }
        if (/@updatedAt/.test(field.attrs)) constraints.push('tự cập nhật khi sửa');
        return { column, type, constraints: constraints.join(', '), doc: field.doc };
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
      const key = column.constraints.startsWith('PK')
        ? ' PK'
        : column.constraints.includes('FK') ? ' FK' : column.constraints.includes('UNIQUE') ? ' UK' : '';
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
      lines.push(`  ${tableOf.get(relation.target)} ${one}--o{ ${model.table} : "${relation.fields}"`);
    }
  }
  lines.push('```');
  return lines.join('\n');
}

const parsed = parse();
const models = describe(parsed);
const out = [];
out.push('# Phụ lục mục 3.4 — ERD và từ điển dữ liệu sinh từ schema Prisma');
out.push('');
out.push(`> Tệp được sinh tự động bởi \`node backend/scripts/generate-data-dictionary.mjs\` từ \`backend/prisma/schema/*.prisma\`.`);
out.push('> Không sửa tay — sửa schema rồi chạy lại. Mô tả cột lấy từ chú thích `///` trong schema; cột trống mô tả giữ nguyên');
out.push('> mô tả đang có trong báo cáo. Kiểu dữ liệu là kiểu MySQL thật (Prisma 7 + MySQL 8.4).');
out.push('');
out.push(`Tổng số bảng: **${models.length}** (${Object.keys(DOMAINS).length} miền).`);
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
    if (model.composite.length) out.push('', `Ràng buộc/chỉ mục nhiều cột: ${model.composite.join('; ')}.`);
    out.push('');
  }
}
out.push('CHECK constraint (Prisma không biểu diễn) nằm trong các tệp `backend/prisma/migrations/*/migration.sql`.');
writeFileSync(output, `${out.join('\n')}\n`);
console.log(`Đã ghi ${output} (${models.length} bảng)`);
