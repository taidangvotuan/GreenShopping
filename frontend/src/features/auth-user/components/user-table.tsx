'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Input } from '../../../shared/components/ui/input';
import { Pagination } from '../../../shared/components/ui/pagination';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { useCurrentUser } from '../hooks/use-current-user';
import { userApi, usersKey } from '../services/user-api';
import { AssignRoleControl, roleLabels } from './assign-role-dialog';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });

const statusLabels: Record<string, string> = {
  ACTIVE: 'Hoạt động',
  INACTIVE: 'Ngừng hoạt động',
  LOCKED: 'Đã khóa',
  PENDING: 'Chờ kích hoạt',
};

/** UC-13 — quản lý tài khoản: ADMIN/STAFF xem, tìm kiếm; chỉ ADMIN đặt vai trò. */
export function UserTable() {
  const { user: me } = useCurrentUser();
  const isAdmin = !!me?.roles.includes('ADMIN');
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const search = useDebounce(keyword.trim(), 400);
  const users = useQuery({
    queryKey: [...usersKey, page, search],
    queryFn: () => userApi.list(page, search),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold text-primary-900">Tài khoản người dùng</h1>
        <p className="mt-1 text-sm text-gray-600">
          {isAdmin
            ? 'Đổi vai trò được ghi nhật ký kiểm toán và có hiệu lực ngay ở yêu cầu tiếp theo của tài khoản đó.'
            : 'Nhân viên vận hành chỉ xem danh sách; đổi vai trò thuộc quyền quản trị viên.'}
        </p>
      </header>
      <div className="max-w-md">
        <Input
          label="Tìm theo email, họ tên hoặc số điện thoại"
          value={keyword}
          maxLength={100}
          onChange={(event) => {
            setKeyword(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <ErrorMessage error={users.error} />
      {users.isPending && <p role="status">Đang tải tài khoản…</p>}
      {users.data && (
        <div className={`overflow-x-auto rounded-xl border border-gray-200 bg-white ${users.isFetching ? 'opacity-60' : ''}`}>
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3 font-medium">Tài khoản</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Vai trò hiện tại</th>
                <th className="px-4 py-3 font-medium">Ngày tạo</th>
                {isAdmin && <th className="px-4 py-3 font-medium">Đặt vai trò</th>}
              </tr>
            </thead>
            <tbody>
              {users.data.items.map((user) => (
                <tr key={user.userId} className="border-t border-gray-100 align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{user.fullName}</p>
                    <p className="text-gray-600">{user.email}</p>
                    {user.phone && <p className="text-gray-600">{user.phone}</p>}
                  </td>
                  <td className="px-4 py-3">{statusLabels[user.status] ?? user.status}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {user.roles.map((role) => (
                        <span key={role} className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-medium text-primary-900">
                          {roleLabels[role] ?? role}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{dateFormat.format(new Date(user.createdAt))}</td>
                  {isAdmin && (
                    <td className="px-4 py-3">
                      <AssignRoleControl
                        key={user.roles.join(',')}
                        user={user}
                        disabled={user.userId === me?.userId}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {users.data.items.length === 0 && <p className="p-4 text-sm text-gray-600">Không có tài khoản phù hợp.</p>}
        </div>
      )}
      {users.data && (
        <Pagination page={page} total={users.data.meta.total} pageSize={users.data.meta.limit} onChange={setPage} />
      )}
    </section>
  );
}
