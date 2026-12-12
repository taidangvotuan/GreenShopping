import { CalendarClock, CheckCircle2, CircleMinus, Clock, XCircle } from 'lucide-react';
import { formatDateOnly } from '../../../shared/utils/date.util';
import { dateTime, panel } from '../../cart-order/components/checkout-summary';
import type { EvaluationRecord, GreenScorePreview, GreenScoreResult } from '../types';
import { CRITERION_REQUIREMENT_NOTE, CriterionRequirementBadge, evaluationMeta, MetaBadge } from './green-status';

const formatScore = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

function ScoreValue({ result, label }: { result: GreenScoreResult; label: string }) {
  return (
    <div className="rounded-lg bg-gray-50 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-600">{label}</p>
      <p className="mt-1 text-3xl font-bold text-primary-900">
        {result.weightedScore === null ? '—' : formatScore.format(result.weightedScore)}
        <span className="text-base font-medium text-gray-600">/100</span>
      </p>
      <p className={`text-xs ${result.status === 'PUBLISHED' ? 'text-primary-800' : 'text-amber-800'}`}>
        {result.status === 'PUBLISHED' ? 'Đủ điều kiện công bố' : 'Chưa đủ điều kiện công bố'}
      </p>
    </div>
  );
}

/**
 * UC-11: Green Score dự kiến trước khi gửi duyệt — "hiện tại" chỉ tính minh chứng đã duyệt, "dự kiến" tính cả
 * minh chứng đang chờ duyệt. Điểm dự kiến KHÔNG phải điểm đã công bố (Bảng 3.2 bước 2).
 */
export function GreenScorePreviewCard({ preview }: { preview: GreenScorePreview }) {
  const { projected } = preview;
  return (
    <section className={`${panel} space-y-4`} aria-labelledby="green-preview-title">
      <header>
        <h2 id="green-preview-title" className="text-lg font-semibold">
          Green Score dự kiến
        </h2>
        <p className="text-sm text-gray-600">
          {preview.ruleVersion ? `Theo bộ tiêu chí phiên bản ${preview.ruleVersion}. ` : ''}
          Minh chứng đang chờ duyệt được tính theo mức tối đa để xem trước, kể cả minh chứng có ngày bắt đầu hiệu lực ở
          tương lai. Điểm công bố dựa trên điểm kiểm duyệt và chỉ tính minh chứng đã đến ngày hiệu lực.
        </p>
        <p className="mt-2 text-xs text-gray-600">{CRITERION_REQUIREMENT_NOTE}</p>
      </header>
      {projected.details.length === 0 ? (
        <p className="text-sm text-gray-600">{projected.explanation}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScoreValue result={preview.current} label="Đã được duyệt" />
            <ScoreValue result={projected} label="Dự kiến nếu hồ sơ chờ duyệt đạt" />
          </div>
          {projected.missingRequired.length > 0 && (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Thiếu minh chứng cho tiêu chí bắt buộc: <b>{projected.missingRequired.map((item) => item.name).join(', ')}</b>.
              Sản phẩm chưa thể gửi duyệt cho đến khi bổ sung.
            </p>
          )}
          <ul className="divide-y divide-gray-100 text-sm">
            {projected.details.map((item) => (
              <li key={item.criterionId} className="flex items-start gap-2 py-2">
                {item.startsOn ? (
                  <CalendarClock className="mt-0.5 size-4 shrink-0 text-blue-800" aria-label="Chưa đến ngày hiệu lực" />
                ) : item.pending ? (
                  <Clock className="mt-0.5 size-4 shrink-0 text-amber-700" aria-label="Chờ duyệt" />
                ) : item.result === 'PASS' ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary-800" aria-label="Đạt" />
                ) : item.result === 'PARTIAL' ? (
                  <CircleMinus className="mt-0.5 size-4 shrink-0 text-primary-800" aria-label="Đạt một phần" />
                ) : (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-gray-400" aria-label="Chưa đạt" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {item.name}
                    <CriterionRequirementBadge required={item.isRequired} />
                    <span className="ml-1 text-gray-600">· {formatScore.format(item.weight)}%</span>
                  </p>
                  {item.startsOn && (
                    <p className="text-xs font-medium text-blue-800">
                      Có hiệu lực từ {formatDateOnly(item.startsOn)} — được tính vào Green Score công bố từ ngày này.
                    </p>
                  )}
                  <p className="tabular-nums text-gray-700">
                    {formatScore.format(item.score)}/100 · Đóng góp {formatScore.format(item.weightedScore)} điểm
                  </p>
                  <p className="text-xs text-gray-600">{item.explanation}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Lịch sử GreenEvaluation (version tăng dần, bản cũ SUPERSEDED) — minh bạch cách tính điểm. */
export function EvaluationHistory({ evaluations }: { evaluations: EvaluationRecord[] }) {
  return (
    <section className={`${panel} space-y-3`} aria-labelledby="evaluation-history-title">
      <h2 id="evaluation-history-title" className="text-lg font-semibold">
        Lịch sử đánh giá xanh
      </h2>
      {evaluations.length === 0 && <p className="text-sm text-gray-600">Chưa có lần đánh giá nào.</p>}
      {evaluations.map((evaluation) => (
        <details key={evaluation.id} className="rounded-lg border border-gray-200 p-3 text-sm" open={evaluation === evaluations[0]}>
          <summary className="cursor-pointer">
            <span className="ml-1 inline-flex flex-wrap items-center gap-2">
              <b>Phiên bản {evaluation.version}</b>
              <MetaBadge meta={evaluationMeta[evaluation.status]} />
              <span>{evaluation.score === null ? 'Không công bố điểm' : `${formatScore.format(evaluation.score)}/100`}</span>
              <span className="text-gray-600">
                {dateTime(evaluation.evaluatedAt)} · {evaluation.evaluatedBy?.fullName ?? 'Hệ thống (tác vụ định kỳ)'}
              </span>
            </span>
          </summary>
          <p className="mt-2 text-gray-700">{evaluation.explanation}</p>
          <ul className="mt-2 space-y-1">
            {evaluation.details.map((detail) => (
              <li key={detail.criterionId} className="flex flex-wrap justify-between gap-2 text-xs">
                <span>{detail.name} · trọng số {formatScore.format(detail.weight)}% (v{detail.ruleVersion})</span>
                <span className="tabular-nums">
                  {formatScore.format(detail.score)}/100 · Đóng góp {formatScore.format(detail.weightedScore)} điểm
                </span>
                <span className="text-gray-600">{detail.explanation}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
