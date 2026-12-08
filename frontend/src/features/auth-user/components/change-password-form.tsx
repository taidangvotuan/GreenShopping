'use client';

import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { PASSWORD_REGEX } from '../schemas';
import { userApi } from '../services/user-api';

/** UC-03: đổi mật khẩu — cùng chính sách với đăng ký; server xác minh mật khẩu hiện tại và ghi audit log. */
export function ChangePasswordForm() {
  const [localError, setLocalError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const change = useMutation({
    mutationFn: userApi.changePassword,
    onSuccess: () => setDone(true),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');
    const confirmPassword = String(data.get('confirmPassword') ?? '');
    setDone(false);
    if (!PASSWORD_REGEX.test(newPassword)) {
      setLocalError('Mật khẩu mới ≥ 8 ký tự, có chữ hoa, chữ thường, chữ số, ký tự đặc biệt (!@#$%^&*), không khoảng trắng.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setLocalError(null);
    change.mutate({ currentPassword, newPassword, confirmPassword }, { onSuccess: () => form.reset() });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="font-semibold">Đổi mật khẩu</h2>
      <Input name="currentPassword" type="password" label="Mật khẩu hiện tại" required autoComplete="current-password" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input name="newPassword" type="password" label="Mật khẩu mới" required autoComplete="new-password" />
        <Input name="confirmPassword" type="password" label="Nhập lại mật khẩu mới" required autoComplete="new-password" />
      </div>
      {localError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {localError}
        </p>
      )}
      <ErrorMessage error={change.error} />
      {done && <p role="status" className="text-sm text-primary-900">Đã đổi mật khẩu.</p>}
      <Button type="submit" variant="outline" isLoading={change.isPending}>
        Đổi mật khẩu
      </Button>
    </form>
  );
}
