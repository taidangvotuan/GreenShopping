'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { getApiErrorMessage } from '../../../shared/lib/api-client';
import { useResendRegistrationCode, useVerifyRegistration } from '../hooks/use-auth';
import { verifyEmailSchema, type VerifyEmailInput, type VerifyEmailValues } from '../schemas';
import type { PendingRegistration } from '../types';

/** Đếm ngược số giây còn phải chờ; đổi `restartKey` để đếm lại từ đầu. */
function useCountdown(seconds: number, restartKey: number): number {
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    const endsAt = Date.now() + seconds * 1000;
    const tick = () => setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [seconds, restartKey]);
  return remaining;
}

/** Bước 2 của đăng ký: nhập mã 6 số đã gửi tới email. Tài khoản chỉ được tạo khi mã đúng. */
export function VerifyEmailForm({
  pending,
  redirect,
  onBack,
}: {
  pending: PendingRegistration;
  redirect?: string;
  onBack: () => void;
}) {
  const verify = useVerifyRegistration(redirect);
  const resend = useResendRegistrationCode();
  const [sentCount, setSentCount] = useState(0);
  const wait = useCountdown(pending.resendAfterSeconds, sentCount);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isValid },
  } = useForm<VerifyEmailInput, unknown, VerifyEmailValues>({
    resolver: zodResolver(verifyEmailSchema),
    mode: 'onChange',
    defaultValues: { code: '' },
  });

  const onSubmit = ({ code }: VerifyEmailValues) => {
    resend.reset();
    verify.mutate({ registrationId: pending.registrationId, code });
  };

  const onResend = () => {
    verify.reset();
    resend.mutate(pending.registrationId, {
      onSuccess: () => {
        reset();
        setSentCount((count) => count + 1);
      },
    });
  };

  const error = verify.error ?? resend.error;
  // Đã tạo xong tài khoản, đang chuyển sang trang đăng nhập → không cho bấm lại
  const isVerifying = verify.isPending || verify.isSuccess;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
      <div role="status" className="rounded-lg bg-primary-100 p-4 text-sm text-primary-900">
        <p className="font-semibold">Xác thực email của bạn</p>
        <p className="mt-1 break-words text-gray-700">
          Mã 6 chữ số đã được gửi tới <strong>{pending.email}</strong>, có hiệu lực trong{' '}
          {Math.round(pending.expiresInSeconds / 60)} phút. Nếu chưa thấy, hãy xem cả mục Thư rác.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {getApiErrorMessage(error)}
        </p>
      )}

      <Input
        label="Mã xác thực"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        maxLength={6}
        required
        autoFocus
        className="text-center text-lg font-semibold tracking-[0.5em]"
        error={errors.code?.message}
        {...register('code')}
      />

      <Button
        type="submit"
        size="lg"
        fullWidth
        isLoading={isVerifying}
        disabled={!isValid || isVerifying || resend.isPending}
      >
        Xác nhận và tạo tài khoản
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-4">
        <Button variant="ghost" size="sm" onClick={onBack} disabled={isVerifying || resend.isPending}>
          ← Sửa thông tin
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onResend}
          isLoading={resend.isPending}
          disabled={wait > 0 || isVerifying}
        >
          {wait > 0 ? `Gửi lại mã sau ${wait} giây` : 'Gửi lại mã'}
        </Button>
      </div>
    </form>
  );
}
