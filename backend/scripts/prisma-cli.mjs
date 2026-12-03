// Chạy Prisma CLI KHỚP với @prisma/client của backend (7.x), bất kể bản nào đang được hoist ở gốc monorepo.
// Gốc repo có thể cài một bản `prisma` khác (vd. 8.x RC, bin ở dist/) → đường dẫn cứng
// ../node_modules/prisma/build/index.js sẽ hỏng. Resolve từ thư mục backend luôn ưu tiên backend/node_modules.
//
// Dùng: node --env-file=.env.test scripts/prisma-cli.mjs migrate deploy
// (CLI của Prisma đọc process.argv.slice(2) → các tham số phía sau được giữ nguyên.)
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require(require.resolve('prisma/build/index.js'));
