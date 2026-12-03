import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { trimText } from '../../shop-product.shared';

export const ITEM_DECISIONS = ['APPROVED', 'REJECTED'] as const;
export type ItemDecision = (typeof ITEM_DECISIONS)[number];
export const CLAIM_DECISIONS = ['APPROVED', 'REJECTED', 'NEEDS_INFO'] as const;
export type ClaimDecision = (typeof CLAIM_DECISIONS)[number];

const NOTE_REQUIRED = 'Vui lòng nhập lý do (tối thiểu 5 ký tự) để Seller biết cách khắc phục';

/**
 * PATCH /green-moderation/certifications/:id và /evidences/:id — Staff duyệt từng hồ sơ (UC-09, FR-16).
 * REJECTED bắt buộc review_note (<<extend>> Nhập lý do từ chối); APPROVED cho phép ghi chú tùy chọn.
 */
export class ReviewGreenItemDto {
  @ApiProperty({ enum: ITEM_DECISIONS })
  @IsIn(ITEM_DECISIONS, { message: 'Quyết định chỉ nhận APPROVED hoặc REJECTED' })
  decision: ItemDecision;

  @ApiPropertyOptional({ description: 'Bắt buộc khi REJECTED' })
  @ValidateIf((dto: ReviewGreenItemDto) => dto.decision === 'REJECTED' || dto.reviewNote !== undefined)
  @Transform(trimText)
  @IsString({ message: NOTE_REQUIRED })
  @IsNotEmpty({ message: NOTE_REQUIRED })
  @MinLength(5, { message: NOTE_REQUIRED })
  @MaxLength(1000)
  reviewNote?: string;
}

/** Chỉ nhận điểm khi Staff duyệt minh chứng. */
export class ReviewGreenEvidenceDto extends ReviewGreenItemDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100, example: 85 })
  @ValidateIf((dto: ReviewGreenEvidenceDto) => dto.score !== undefined)
  @IsInt({ message: 'Điểm tiêu chí phải là số nguyên' })
  @Min(0, { message: 'Điểm tiêu chí không được nhỏ hơn 0' })
  @Max(100, { message: 'Điểm tiêu chí không được vượt quá 100' })
  score?: number;
}

/** PATCH /green-moderation/claims/:id — REJECTED và NEEDS_INFO bắt buộc phản hồi cho Seller. */
export class ReviewGreenClaimDto {
  @ApiProperty({ enum: CLAIM_DECISIONS })
  @IsIn(CLAIM_DECISIONS, { message: 'Quyết định chỉ nhận APPROVED, REJECTED hoặc NEEDS_INFO' })
  decision: ClaimDecision;

  @ApiPropertyOptional({ description: 'Bắt buộc khi REJECTED hoặc NEEDS_INFO' })
  @ValidateIf((dto: ReviewGreenClaimDto) => dto.decision !== 'APPROVED' || dto.reviewNote !== undefined)
  @Transform(trimText)
  @IsString({ message: NOTE_REQUIRED })
  @IsNotEmpty({ message: NOTE_REQUIRED })
  @MinLength(5, { message: NOTE_REQUIRED })
  @MaxLength(1000)
  reviewNote?: string;
}
