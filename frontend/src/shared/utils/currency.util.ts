const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

/** 289000 | "289000" → "289.000 ₫" */
export const formatVnd = (amount: string | number): string => vnd.format(Number(amount));
