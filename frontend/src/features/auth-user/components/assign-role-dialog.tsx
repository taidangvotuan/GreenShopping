'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { ROLE_PRIORITY } from '../../../shared/lib/route-permissions';
import { userApi, usersKey } from '../services/user-api';
import type { ManagedUser, RoleName } from '../types';

export const roleLabels: Record<RoleName, string> = {
  ADMIN: 'Quản trị viên',
  STAFF: 'Nhân viên vận hành',
  SELLER: 'Người bán',
  CUSTOMER: 'Khách hàng',
};

/**
 * UC-13: ADMIN đặt MỘT vai trò cho tài khoản (backend thay toàn bộ vai trò, ghi audit log, chặn tự đổi quyền của mình).
 * Người bán nên được cấp qua luồng duyệt hồ sơ mở shop (giữ cả CUSTOMER); dùng màn này cho STAFF/ADMIN hoặc thu hồi quyền.
 */
export function AssignRoleControl({ user, disabled }: { user: ManagedUser; disabled: boolean }) {
  const current = ROLE_PRIORITY.find((role) => user.roles.includes(role)) ?? 'CUSTOMER';
  const [role, setRole] = useState<RoleName>(current);
  const cache = useQueryClient();
  const assign = useMutation({
    mutationFn: () => userApi.assignRole(user.userId, role),
    onSuccess: () => cache.invalidateQueries({ queryKey: usersKey }),
  });
  const unchanged = user.roles.length === 1 && user.roles[0] === role;

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (
          !unchanged &&
          window.confirm(`Đặt vai trò "${roleLabels[role]}" cho ${user.email}? Các vai trò hiện có sẽ được thay thế.`)
        ) {
          assign.mutate();
        }
      }}
    >
      <label className="sr-only" htmlFor={`role-${user.userId}`}>
        Vai trò của {user.email}
      </label>
      <select
        id={`role-${user.userId}`}
        value={role}
        disabled={disabled || assign.isPending}
        onChange={(event) => setRole(event.target.value as RoleName)}
        className="rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm"
      >
        {ROLE_PRIORITY.map((value) => (
          <option key={value} value={value}>
            {roleLabels[value]}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="outline" disabled={disabled || unchanged} isLoading={assign.isPending}>
        Lưu
      </Button>
      <ErrorMessage error={assign.error} />
    </form>
  );
}
