/**
 * "2028-02-29" (cột DATE) → "29/02/2028". Tách chuỗi thay vì new Date(...) để không lệch ngày theo múi giờ.
 * Chuỗi không đúng dạng được trả lại nguyên văn.
 */
export function formatDateOnly(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

const VIETNAM_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function vietnamParts(value: string | Date) {
  const parts = Object.fromEntries(
    VIETNAM_PARTS.formatToParts(typeof value === 'string' ? new Date(value) : value).map((part) => [part.type, part.value]),
  );
  return parts as Record<'day' | 'month' | 'year' | 'hour' | 'minute', string>;
}

/** Thời điểm (ISO) → "dd/mm/yyyy" theo giờ Việt Nam — định dạng ngày dùng chung trên toàn web. */
export function formatDate(value: string | Date): string {
  const { day, month, year } = vietnamParts(value);
  return `${day}/${month}/${year}`;
}

/** Thời điểm (ISO) → "dd/mm/yyyy HH:mm" theo giờ Việt Nam. */
export function formatDateTime(value: string | Date): string {
  const { day, month, year, hour, minute } = vietnamParts(value);
  return `${day}/${month}/${year} ${hour}:${minute}`;
}
