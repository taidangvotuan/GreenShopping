import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { GreenClaimType } from '../../../../generated/prisma/client';
import { collapseSpaces, trimValue } from '../../../auth-user/auth/auth.constants';
import {
  IsDateOnly,
  trimText,
  URL_OR_PATH_MESSAGE,
  URL_OR_PATH_REGEX,
} from '../../shop-product.shared';

/** POST /seller/products/:productId/certifications — khai báo chứng nhận cụ thể (UC-11, FR-13). */
export class SubmitCertificationDto {
  @ApiProperty({ format: 'uuid', description: 'Loại chứng nhận đang sử dụng (GET /certifications)' })
  @IsUUID('all', { message: 'Loại chứng nhận không hợp lệ' })
  certificationId: string;

  @ApiProperty({ example: 'FSC-C123456' })
  @Transform(trimValue)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập số hiệu chứng nhận' })
  @MaxLength(150)
  certificateNumber: string;

  @ApiProperty({ example: '2026-01-15' })
  @IsDateOnly({ message: 'Ngày cấp phải có dạng YYYY-MM-DD' })
  issuedAt: string;

  @ApiProperty({ example: '2028-01-15' })
  @IsDateOnly({ message: 'Ngày hết hạn phải có dạng YYYY-MM-DD' })
  expiresAt: string;

  @ApiPropertyOptional({ example: 'https://example.com/fsc.pdf', description: 'Dùng khi không gửi tệp PDF' })
  @Transform(trimValue)
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Matches(URL_OR_PATH_REGEX, { message: URL_OR_PATH_MESSAGE })
  @MaxLength(2000)
  documentUrl?: string;
}

/** POST /seller/products/:productId/evidences — minh chứng cho một tiêu chí đang áp dụng (mỗi tiêu chí một hồ sơ). */
export class SubmitEvidenceDto {
  @ApiProperty({ format: 'uuid', description: 'Tiêu chí thuộc bộ đang áp dụng (GET /green-criteria)' })
  @IsUUID('all', { message: 'Tiêu chí không hợp lệ' })
  criterionId: string;

  @ApiPropertyOptional({
    example: 'https://example.com/test-report.pdf',
    description: 'Dùng khi không gửi tệp `document` (PDF/JPEG/PNG/WebP); phải có đúng một trong hai',
  })
  @Transform(trimValue)
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @Matches(URL_OR_PATH_REGEX, { message: URL_OR_PATH_MESSAGE })
  @MaxLength(2000)
  documentUrl?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 'SGS Việt Nam', maxLength: 255 })
  @IsOptional()
  @Transform(collapseSpaces)
  @IsString()
  @MaxLength(255)
  source?: string;

  @ApiProperty({
    example: '2027-01-01',
    description: 'Từ hôm nay (giờ Việt Nam) trở đi; ngày tương lai được tính vào Green Score công bố từ ngày đó',
  })
  @IsDateOnly({ message: 'Ngày bắt đầu hiệu lực phải có dạng YYYY-MM-DD' })
  validFrom: string;

  @ApiProperty({ example: '2027-12-31' })
  @IsDateOnly({ message: 'Ngày hết hiệu lực phải có dạng YYYY-MM-DD' })
  validTo: string;
}

export const GREEN_CLAIM_TYPES = ['RECYCLED', 'ORGANIC', 'LOW_CARBON'] as const satisfies readonly GreenClaimType[];

/** POST /seller/products/:productId/claims — tuyên bố xanh chờ Staff kiểm duyệt (chống greenwashing). */
export class SubmitClaimDto {
  @ApiProperty({ enum: GREEN_CLAIM_TYPES })
  @IsIn(GREEN_CLAIM_TYPES, { message: `Loại tuyên bố chỉ nhận ${GREEN_CLAIM_TYPES.join(', ')}` })
  claimType: GreenClaimType;

  @ApiProperty({ example: 'Thân bình 100% thủy tinh tái chế', maxLength: 200 })
  @Transform(collapseSpaces)
  @IsString()
  @MinLength(5, { message: 'Tiêu đề tuyên bố tối thiểu 5 ký tự' })
  @MaxLength(200)
  claimTitle: string;

  @ApiProperty({ maxLength: 5000 })
  @Transform(trimText)
  @IsString()
  @MinLength(10, { message: 'Nội dung tuyên bố tối thiểu 10 ký tự' })
  @MaxLength(5000)
  claimContent: string;

  @ApiPropertyOptional({
    example: 'https://example.com/recycled-content.pdf',
    description: 'Không bắt buộc; dùng khi không gửi tệp `document` (PDF/JPEG/PNG/WebP) — không gửi cả hai',
  })
  @IsOptional()
  @Transform(trimValue)
  @Matches(URL_OR_PATH_REGEX, { message: URL_OR_PATH_MESSAGE })
  @MaxLength(2000)
  evidenceUrl?: string;
}

/** PATCH /seller/products/:productId/claims/:itemId — sửa tuyên bố PENDING/NEEDS_INFO (NEEDS_INFO → gửi lại PENDING). */
export class UpdateClaimDto extends PartialType(SubmitClaimDto) {}
