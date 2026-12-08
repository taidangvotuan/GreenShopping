'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { greenPointApi, greenPointKey } from '../services/green-point-api';
import type { GreenPointRule } from '../types';

/**
 * ADMIN công bố phiên bản quy tắc tích điểm mới. Phiên bản cũ đóng lại (không sửa) nên điểm đã cộng
 * vẫn trỏ đúng quy tắc đã dùng — cùng nguyên tắc phiên bản hóa với bộ tiêu chí xanh.
 */
export function PointRuleForm({ current }: { current: GreenPointRule }) {
  const [message, setMessage] = useState<string | null>(null);
  const cache = useQueryClient();
  const publish = useMutation({
    mutationFn: greenPointApi.publishRule,
    onSuccess: async (rule) => {
      setMessage(`Đã công bố phiên bản ${rule.version}.`);
      await cache.invalidateQueries({ queryKey: greenPointKey });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => Number(form.get(key));
    setMessage(null);
    publish.mutate({
      vndPerPoint: value('vndPerPoint'),
      greenMultiplierPct: value('greenMultiplierPct'),
      ecoPackagingBonus: value('ecoPackagingBonus'),
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="font-semibold">Công bố quy tắc mới</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          name="vndPerPoint"
          label="Số tiền cho 1 điểm (₫)"
          type="number"
          required
          min={1_000}
          max={10_000_000}
          step={1_000}
          defaultValue={current.vndPerPoint}
        />
        <Input
          name="greenMultiplierPct"
          label="Hệ số giao xanh (%)"
          type="number"
          required
          min={100}
          max={500}
          defaultValue={current.greenMultiplierPct}
          hint="150 = nhân 1,5"
        />
        <Input
          name="ecoPackagingBonus"
          label="Thưởng bao bì xanh (điểm)"
          type="number"
          required
          min={0}
          max={1_000}
          defaultValue={current.ecoPackagingBonus}
        />
      </div>
      <ErrorMessage error={publish.error} />
      {message && <p role="status" className="text-sm text-primary-900">{message}</p>}
      <Button type="submit" isLoading={publish.isPending}>
        Công bố phiên bản mới
      </Button>
    </form>
  );
}
