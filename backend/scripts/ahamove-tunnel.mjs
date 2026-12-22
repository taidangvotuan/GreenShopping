// Mở đường hầm ngrok cho webhook Ahamove Staging. Gọi bằng: npm run tunnel:ahamove (ở thư mục gốc).
// Mỗi người dùng domain ngrok cố định của riêng mình (gói miễn phí cấp một domain *.ngrok-free.dev), nên domain
// đọc từ biến NGROK_AHAMOVE_DOMAIN: biến đặt trong shell được ưu tiên, nếu không có thì lấy trong backend/.env.
// Thiếu hoặc sai biến → dừng và báo lỗi, không chạy ngrok với domain của người khác.
// Chỉ dùng thư viện có sẵn của Node, chạy được trên PowerShell lẫn Git Bash. Authtoken ngrok cấu hình riêng
// một lần bằng: ngrok config add-authtoken <token>.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const POLICY_FILE = fileURLToPath(new URL('./ahamove-ngrok-policy.yml', import.meta.url));
const BACKEND_URL = 'http://127.0.0.1:3001';
const WEBHOOK_PATH = '/api/shipments/webhooks/ahamove';
const DOMAIN_PATTERN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

try {
  process.loadEnvFile(ENV_FILE); // không ghi đè biến đã có trong shell
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

// Chấp nhận cả dạng dán từ trình duyệt: có https:// hoặc dấu / ở cuối.
const domain = (process.env.NGROK_AHAMOVE_DOMAIN ?? '')
  .trim()
  .replace(/^https?:\/\//i, '')
  .replace(/\/+$/, '');

if (!DOMAIN_PATTERN.test(domain)) {
  console.error(
    domain
      ? `✘ NGROK_AHAMOVE_DOMAIN="${domain}" không phải tên miền hợp lệ.`
      : '✘ Chưa đặt NGROK_AHAMOVE_DOMAIN.',
  );
  console.error('  Lấy domain cố định của bạn trong ngrok Dashboard, mục Domains (vd. ten-ban.ngrok-free.dev),');
  console.error('  rồi ghi vào backend/.env: NGROK_AHAMOVE_DOMAIN=ten-ban.ngrok-free.dev');
  process.exit(1);
}

console.log(`→ ngrok: https://${domain} → ${BACKEND_URL} (chỉ chuyển POST ${WEBHOOK_PATH})`);
console.log(`  Đăng ký webhook tại Ahamove Staging: https://${domain}${WEBHOOK_PATH}`);

const child = spawn(
  'ngrok',
  ['http', BACKEND_URL, `--url=https://${domain}`, `--traffic-policy-file=${POLICY_FILE}`],
  { stdio: 'inherit' },
);

// Ctrl+C đến cả ngrok; chờ ngrok tự đóng rồi thoát theo mã của nó.
process.on('SIGINT', () => {});
child.on('error', (error) => {
  if (error.code === 'ENOENT') {
    console.error('✘ Không tìm thấy lệnh ngrok trong PATH. Cài ngrok v3 (https://ngrok.com/download');
    console.error('  hoặc winget install Ngrok.Ngrok), mở terminal mới rồi chạy lại.');
  } else {
    console.error(`✘ Không chạy được ngrok: ${error.message}`);
  }
  process.exit(1);
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
