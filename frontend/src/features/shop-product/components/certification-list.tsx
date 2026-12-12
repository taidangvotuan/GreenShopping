'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '../../../shared/components/ui/button';
import { Input } from '../../../shared/components/ui/input';
import { formatDateOnly } from '../../../shared/utils/date.util';
import { dateTime } from '../../cart-order/components/checkout-summary';
import type { ReviewDecision } from '../types';
import type { CertificationRecord, ClaimRecord, EvidenceRecord } from '../types';
import { CertificationDocument } from './certification-document';
import { GreenDocumentLink } from './green-document-link';
import { claimStatusMeta, claimTypeLabels, CriterionRequirementBadge, MetaBadge, verificationMeta } from './green-status';
import { ReasonForm } from './reason-form';

export type DossierTarget = 'certification' | 'evidence' | 'claim';

/**
 * Hành động trên từng hồ sơ: Seller (rút/sửa), Staff (duyệt/từ chối/yêu cầu bổ sung) hoặc chỉ xem
 * (Staff mở hồ sơ của sản phẩm chưa gửi duyệt / đang bị tạm gỡ).
 */
export interface DossierActions {
  mode: 'seller' | 'staff' | 'readonly';
  pendingId?: string | null;
  onWithdraw?: (target: DossierTarget, id: string) => void;
  /** `close` đóng form sửa sau khi lưu thành công */
  onEditClaim?: (claim: ClaimRecord, close: () => void) => ReactNode;
  onReview?: (target: DossierTarget, id: string, decision: ReviewDecision, reviewNote?: string, score?: number) => void;
}

function ReviewNote({ note, reviewer, at }: { note: string | null; reviewer?: { fullName: string } | null; at?: string | null }) {
  if (!note && !reviewer) return null;
  return (
    <p className="text-xs text-gray-700">
      {reviewer && `Duyệt bởi ${reviewer.fullName}${at ? ` lúc ${dateTime(at)}` : ''}. `}
      {note && (
        <>
          <b>Phản hồi:</b> {note}
        </>
      )}
    </p>
  );
}

function StaffReview({
  target,
  id,
  actions,
  allowNeedsInfo,
  approveDisabled,
  scoreWeight,
  scoreGuidance,
}: {
  target: DossierTarget;
  id: string;
  actions: DossierActions;
  allowNeedsInfo?: boolean;
  approveDisabled?: string;
  scoreWeight?: number;
  scoreGuidance?: string | null;
}) {
  const [mode, setMode] = useState<'REJECTED' | 'NEEDS_INFO' | null>(null);
  const [scoreInput, setScoreInput] = useState('');
  const busy = actions.pendingId === id;
  const isEvidence = target === 'evidence';
  const score = Number(scoreInput);
  const canScore = scoreInput !== '' && Number.isInteger(score) && score >= 0 && score <= 100;
  if (mode) {
    return (
      <ReasonForm
        label={mode === 'REJECTED' ? 'Lý do từ chối (Seller sẽ thấy)' : 'Thông tin cần bổ sung'}
        submitLabel={mode === 'REJECTED' ? 'Xác nhận từ chối' : 'Gửi yêu cầu bổ sung'}
        isPending={busy}
        onCancel={() => setMode(null)}
        onSubmit={(reason) => actions.onReview?.(target, id, mode, reason)}
      />
    );
  }
  return (
    <div className="space-y-2">
      {isEvidence && !approveDisabled && (
        <div className="space-y-2">
          <Input
            label="Điểm tiêu chí (0–100)"
            className="max-w-40"
            type="number"
            min={0}
            max={100}
            step={1}
            required
            disabled={busy}
            value={scoreInput}
            onChange={(event) => setScoreInput(event.target.value)}
            error={scoreInput !== '' && !canScore ? 'Nhập số nguyên từ 0 đến 100.' : undefined}
          />
          {scoreGuidance && <p className="whitespace-pre-line text-xs text-gray-600">{scoreGuidance}</p>}
          {scoreWeight !== undefined && (
            <p className="text-xs text-gray-700" aria-live="polite">
              Trọng số {scoreWeight.toLocaleString('vi-VN')}%
              {canScore && ` · Đóng góp ${(score * scoreWeight / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} điểm`}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          isLoading={busy}
          disabled={!!approveDisabled || (isEvidence && !canScore)}
          title={approveDisabled}
          onClick={() => actions.onReview?.(target, id, 'APPROVED', undefined, isEvidence ? score : undefined)}
        >
          {isEvidence ? 'Duyệt và lưu điểm' : 'Duyệt'}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode('REJECTED')}>
          Từ chối
        </Button>
        {allowNeedsInfo && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode('NEEDS_INFO')}>
            Yêu cầu bổ sung
          </Button>
        )}
        {approveDisabled && <span className="text-xs text-red-700">{approveDisabled}</span>}
      </div>
    </div>
  );
}

const card = 'space-y-2 rounded-lg border border-gray-200 bg-white p-3 text-sm';

export function CertificationRecords({ items, actions }: { items: CertificationRecord[]; actions: DossierActions }) {
  if (!items.length) return <p className="text-sm text-gray-600">Chưa khai báo chứng nhận nào.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {item.certification.name} · Số hiệu {item.certificateNumber}{' '}
              <span className="font-normal text-gray-600">(lần nộp {item.versionNo})</span>
              {item.currentVersion === null && <span className="ml-1 text-xs text-gray-600">· Bản đã thay thế</span>}
            </p>
            <MetaBadge meta={verificationMeta[item.verificationStatus]} />
          </div>
          <p className="text-gray-700">
            {item.certification.issuer} · Cấp {formatDateOnly(item.issuedAt)} · Hết hạn {formatDateOnly(item.expiresAt)}
            {item.isExpired && <b className="text-red-700"> · đã quá hạn</b>}
          </p>
          <CertificationDocument record={item} />
          <ReviewNote note={item.reviewNote} reviewer={item.verifiedBy} at={item.verifiedAt} />
          {item.currentVersion === true && item.verificationStatus === 'PENDING' && actions.mode === 'seller' && (
            <Button size="sm" variant="ghost" isLoading={actions.pendingId === item.id} onClick={() => actions.onWithdraw?.('certification', item.id)}>
              Rút hồ sơ
            </Button>
          )}
          {item.currentVersion === true && item.verificationStatus === 'PENDING' && actions.mode === 'staff' && (
            <StaffReview
              target="certification"
              id={item.id}
              actions={actions}
              approveDisabled={item.isExpired ? 'Chứng nhận đã hết hạn — chỉ có thể từ chối' : undefined}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function EvidenceRecords({
  items,
  actions,
  weights,
}: {
  items: EvidenceRecord[];
  actions: DossierActions;
  weights?: ReadonlyMap<string, number>;
}) {
  if (!items.length) return <p className="text-sm text-gray-600">Chưa khai báo minh chứng nào.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {item.criterion.name}
              <CriterionRequirementBadge required={item.criterion.isRequired} />{' '}
              <span className="font-normal text-gray-600">· bộ tiêu chí v{item.criterion.ruleVersion}</span>
            </p>
            <MetaBadge meta={verificationMeta[item.verificationStatus]} />
          </div>
          <p className="text-gray-700">
            {item.source && `${item.source} · `}Hiệu lực {formatDateOnly(item.validFrom)} – {formatDateOnly(item.validTo)}
            {item.isExpired && <b className="text-red-700"> · đã quá hạn</b>}
            {item.isUpcoming && !item.isExpired && (
              <b className="text-blue-800"> · chưa đến ngày hiệu lực (tính điểm từ {formatDateOnly(item.validFrom)})</b>
            )}{' '}
            ·{' '}
            <GreenDocumentLink kind="evidence" id={item.id} url={item.documentUrl} mime={item.documentMime} />
          </p>
          {item.description && <p className="text-gray-700">{item.description}</p>}
          {item.verifiedScore !== null && <p className="font-semibold">Điểm khi duyệt {item.verifiedScore}/100</p>}
          <ReviewNote note={item.reviewNote} reviewer={item.reviewedBy} at={item.reviewedAt} />
          {item.verificationStatus === 'PENDING' && actions.mode === 'seller' && (
            <Button size="sm" variant="ghost" isLoading={actions.pendingId === item.id} onClick={() => actions.onWithdraw?.('evidence', item.id)}>
              Rút minh chứng
            </Button>
          )}
          {item.verificationStatus === 'PENDING' && actions.mode === 'staff' && (
            <StaffReview
              target="evidence"
              id={item.id}
              actions={actions}
              scoreWeight={weights?.get(item.criterion.code)}
              scoreGuidance={item.scoreGuidance}
              approveDisabled={item.isExpired ? 'Minh chứng đã hết hiệu lực — chỉ có thể từ chối' : undefined}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

export function ClaimRecords({ items, actions }: { items: ClaimRecord[]; actions: DossierActions }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (!items.length) return <p className="text-sm text-gray-600">Chưa có tuyên bố xanh nào.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item.id} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {claimTypeLabels[item.claimType]} · {item.claimTitle}
            </p>
            <MetaBadge meta={claimStatusMeta[item.status]} />
          </div>
          <p className="whitespace-pre-line text-gray-700">{item.claimContent}</p>
          <GreenDocumentLink kind="claim" id={item.id} url={item.evidenceUrl} mime={item.evidenceMime} />
          <ReviewNote note={item.reviewNote} reviewer={item.reviewedBy} at={item.reviewedAt} />
          {actions.mode === 'seller' && ['PENDING', 'NEEDS_INFO', 'APPROVED'].includes(item.status) && (
            <div className="flex flex-wrap gap-2">
              {(item.status === 'PENDING' || item.status === 'NEEDS_INFO') && actions.onEditClaim && (
                <Button size="sm" variant="outline" onClick={() => setEditing(editing === item.id ? null : item.id)}>
                  {item.status === 'NEEDS_INFO' ? 'Bổ sung và gửi lại' : 'Sửa tuyên bố'}
                </Button>
              )}
              <Button size="sm" variant="ghost" isLoading={actions.pendingId === item.id} onClick={() => actions.onWithdraw?.('claim', item.id)}>
                Rút tuyên bố
              </Button>
            </div>
          )}
          {editing === item.id && actions.onEditClaim?.(item, () => setEditing(null))}
          {item.status === 'PENDING' && actions.mode === 'staff' && (
            <StaffReview target="claim" id={item.id} actions={actions} allowNeedsInfo />
          )}
        </li>
      ))}
    </ul>
  );
}
