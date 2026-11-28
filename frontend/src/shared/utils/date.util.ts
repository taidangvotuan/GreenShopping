/**
 * "2028-02-29" (cột DATE) → "29/02/2028". Tách chuỗi thay vì new Date(...) để không lệch ngày theo múi giờ.
 * Chuỗi không đúng dạng được trả lại nguyên văn.
 */
export function formatDateOnly(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}
