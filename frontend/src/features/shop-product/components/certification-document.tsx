'use client';

import { useMutation } from '@tanstack/react-query';
import { Download, ExternalLink } from 'lucide-react';
import { ErrorMessage } from '../../../shared/components/feedback/error-message';
import { Button } from '../../../shared/components/ui/button';
import { certificationDocumentLink } from '../schemas';
import { certificationApi } from '../services/certification-api';
import type { CertificationRecord } from '../types';

export function CertificationDocument({
  record,
}: {
  record: Pick<CertificationRecord, 'id' | 'documentType' | 'documentUrl'>;
}) {
  const download = useMutation({
    mutationFn: certificationApi.readPdf,
    onSuccess: (file) => {
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'chung-nhan.pdf';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });

  if (record.documentType === 'PDF') {
    return (
      <div className="space-y-2">
        <Button
          variant="outline"
          size="sm"
          isLoading={download.isPending}
          onClick={() => download.mutate(record.id)}
        >
          <Download className="size-4" aria-hidden /> Tải tài liệu PDF
        </Button>
        <ErrorMessage error={download.error} />
      </div>
    );
  }

  const href = certificationDocumentLink(record.documentUrl);
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 text-sm font-medium text-primary-900 underline"
    >
      <ExternalLink className="size-4" aria-hidden /> Mở URL tài liệu
    </a>
  ) : (
    <p className="text-sm text-gray-600">URL tài liệu không hợp lệ.</p>
  );
}
