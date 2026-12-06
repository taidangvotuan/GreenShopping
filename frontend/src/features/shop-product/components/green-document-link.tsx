'use client';

import { useMutation } from '@tanstack/react-query';
import { Download, ExternalLink } from 'lucide-react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { sellerProductApi } from '../services/seller-product-api';
import type { GreenDocumentMime } from '../types';

const EXTENSIONS: Record<GreenDocumentMime, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Tài liệu minh chứng của tiêu chí / tuyên bố xanh: URL → mở tab mới; tệp đã tải lên → tải về qua API
 * (riêng tư, cần token nên không dùng <a href> trực tiếp).
 */
export function GreenDocumentLink({
  kind,
  id,
  url,
  mime,
}: {
  kind: 'evidence' | 'claim';
  id: string;
  url: string | null;
  mime: GreenDocumentMime | null;
}) {
  const download = useMutation({
    mutationFn: () =>
      kind === 'evidence' ? sellerProductApi.readEvidenceDocument(id) : sellerProductApi.readClaimDocument(id),
    onSuccess: (file) => {
      const objectUrl = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `minh-chung.${mime ? EXTENSIONS[mime] : 'bin'}`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    },
  });

  if (mime) {
    return (
      <span className="inline-flex flex-col gap-1">
        <button
          type="button"
          onClick={() => download.mutate()}
          disabled={download.isPending}
          className="inline-flex items-center gap-1 text-primary-800 underline disabled:cursor-wait disabled:opacity-60"
        >
          {mime === 'application/pdf' ? 'Tải tệp PDF' : 'Tải ảnh minh chứng'} <Download className="size-3.5" aria-hidden />
        </button>
        <ErrorMessage error={download.error} />
      </span>
    );
  }
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary-800 underline">
      Tài liệu <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}
