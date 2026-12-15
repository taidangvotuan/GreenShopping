'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { Pagination } from '../../../shared/components/ui/pagination';
import { Textarea } from '../../../shared/components/ui/textarea';
import { useDebounce } from '../../../shared/hooks/use-debounce';
import { formatDate } from '../../../shared/utils/date.util';
import { useCurrentUser } from '../hooks/use-current-user';
import { userApi, usersKey } from '../services/user-api';
import type { ManagedUser, UserStatus } from '../types';
import { AssignRoleControl, roleLabels } from './assign-role-dialog';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short' });

const statusLabels: Record<UserStatus, string> = {
  ACTIVE: 'Hoạt động',
  INACTIVE: 'Ngừng hoạt động',
  LOCKED: 'Đã khóa',
  PENDING: 'Chờ kích hoạt',
};

/** UC-13 — ADMIN quản lý vai trò và trạng thái, STAFF xem và tìm kiếm. */
export function UserTable() {
  const { user: me } = useCurrentUser();
  const isAdmin = !!me?.roles.includes('ADMIN');
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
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
            ? 'Thay đổi vai trò và trạng thái được ghi nhật ký kiểm toán và có hiệu lực ở yêu cầu tiếp theo của tài khoản.'
            : 'Nhân viên vận hành có thể xem và tìm kiếm tài khoản. Quản trị viên có thể đổi vai trò và trạng thái.'}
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
                {isAdmin && (
                  <>
                    <th className="px-4 py-3 font-medium">Đặt vai trò</th>
                    <th className="px-4 py-3 font-medium">Khóa / mở khóa</th>
                  </>
                )}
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
                  <td className="px-4 py-3 tabular-nums">{formatDate(user.createdAt)}</td>
                  {isAdmin && (
                    <>
                      <td className="px-4 py-3">
                        <AssignRoleControl
                          key={user.roles.join(',')}
                          user={user}
                          disabled={user.userId === me?.userId}
                        />
                      </td>
                      <td className="px-4 py-3">
                        {user.userId === me?.userId ? (
                          <span className="text-gray-600">Tài khoản của bạn</span>
                        ) : (user.status === 'ACTIVE' || user.status === 'LOCKED') && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="whitespace-nowrap"
                            aria-label={`${user.status === 'LOCKED' ? 'Mở khóa' : 'Khóa'} tài khoản ${user.email}`}
                            onClick={() => setSelectedUser(user)}
                          >
                            {user.status === 'LOCKED' ? 'Mở khóa' : 'Khóa'}
                          </Button>
                        )}
                      </td>
                    </>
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
      {isAdmin && selectedUser && (
        <AccountStatusDialog user={selectedUser} onDismiss={() => setSelectedUser(null)} />
      )}
    </section>
  );
}

function AccountStatusDialog({ user, onDismiss }: { user: ManagedUser; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [reason, setReason] = useState('');
  const cache = useQueryClient();
  const isLocking = user.status !== 'LOCKED';
  const action = isLocking ? 'Khóa' : 'Mở khóa';
  const trimmedReason = reason.trim();

  function dismiss() {
    dialog.current?.close();
    onDismiss();
  }

  const change = useMutation({
    mutationFn: (reason: string) => userApi.setStatus(user.userId, isLocking ? 'LOCKED' : 'ACTIVE', reason),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: usersKey });
      dismiss();
    },
  });

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-gray-200 bg-white p-5 text-gray-900 backdrop:bg-gray-950/40"
      onCancel={(event) => {
        event.preventDefault();
        if (!change.isPending) dismiss();
      }}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmedReason && !change.isPending) change.mutate(trimmedReason);
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold">{action} tài khoản</h2>
        <p id={descriptionId} className="text-sm text-gray-700">
          Tài khoản <strong className="break-words">{user.email}</strong>{' '}
          {isLocking ? 'sẽ mất quyền truy cập ngay ở yêu cầu tiếp theo.' : 'sẽ có thể đăng nhập lại.'}
        </p>
        <Textarea
          label="Lý do"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={3}
          maxLength={500}
          disabled={change.isPending}
          required
        />
        <ErrorMessage error={change.error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={dismiss} disabled={change.isPending}>Hủy</Button>
          <Button
            type="submit"
            variant={isLocking ? 'danger' : 'primary'}
            disabled={!trimmedReason}
            isLoading={change.isPending}
          >
            {action} tài khoản
          </Button>
        </div>
      </form>
    </dialog>
  );
}
