/** Bỏ dấu và hoa/thường để so khớp: "go tre" tìm được "Gỗ tre", "do da" tìm được "Đồ da". */
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/gi, 'd').toLowerCase();

/** Lọc danh sách đã tải đủ về trình duyệt; danh sách phân trang phải tìm ở backend. */
export function matchesSearch(search: string, ...fields: (string | null | undefined)[]) {
  const term = fold(search.trim());
  return !term || fields.some((field) => !!field && fold(field).includes(term));
}
