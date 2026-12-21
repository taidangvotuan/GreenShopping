import { Search } from 'lucide-react';
import { Input } from './input';

/** Ô tìm kiếm của các danh sách quản lý: kết quả lọc ngay khi gõ, không cần nút bấm. */
export function SearchInput({
  label,
  placeholder,
  value,
  onSearch,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onSearch: (value: string) => void;
}) {
  return (
    <div className="relative">
      <Input
        type="search"
        label={label}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={100}
        className="pl-9"
        value={value}
        onChange={(event) => onSearch(event.target.value)}
      />
      <Search aria-hidden className="pointer-events-none absolute bottom-3.5 left-3 size-4 text-gray-500" />
    </div>
  );
}
