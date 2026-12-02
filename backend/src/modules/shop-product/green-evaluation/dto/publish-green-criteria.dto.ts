import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { collapseSpaces } from '../../../auth-user/auth/auth.constants';
import { trimText } from '../../shop-product.shared';
import { SCORING_RULE_TYPES, type ScoringRuleType } from '../green-score';

export const MAX_CRITERIA = 20;
export const CRITERION_CODE_REGEX = /^[A-Z][A-Z0-9_]{1,49}$/;

export class ScoringRuleDto {
  @ApiProperty({ enum: SCORING_RULE_TYPES, example: 'BINARY_EVIDENCE' })
  @IsIn(SCORING_RULE_TYPES, { message: `scoringRule.type chỉ nhận ${SCORING_RULE_TYPES.join(', ')}` })
  type: ScoringRuleType;
}

export class GreenCriterionInputDto {
  @ApiProperty({ example: 'RECYCLED_MATERIAL', description: 'Mã ổn định giữa các phiên bản (A-Z, 0-9, _)' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(CRITERION_CODE_REGEX, { message: 'Mã tiêu chí gồm 2–50 ký tự A-Z, 0-9, _ và bắt đầu bằng chữ cái' })
  code: string;

  @ApiProperty({ example: 'Nguyên liệu tái chế' })
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tên tiêu chí' })
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ example: 30, description: '0 < weight <= 100, tối đa 2 chữ số thập phân' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Trọng số là số, tối đa 2 chữ số thập phân' })
  @Min(0.01, { message: 'Trọng số phải lớn hơn 0' })
  @Max(100, { message: 'Trọng số không vượt quá 100' })
  weight: number;

  @ApiProperty({ default: false })
  @IsBoolean()
  isRequired: boolean;

  @ApiPropertyOptional({ type: ScoringRuleDto, default: { type: 'BINARY_EVIDENCE' } })
  @IsOptional()
  @ValidateNested()
  @Type(() => ScoringRuleDto)
  scoringRule?: ScoringRuleDto;
}

/** PUT /green-criteria — Admin công bố TRỌN BỘ tiêu chí mới (tổng trọng số = 100) → rule_version mới. */
export class PublishGreenCriteriaDto {
  @ApiProperty({ type: [GreenCriterionInputDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Bộ tiêu chí cần ít nhất 1 tiêu chí' })
  @ArrayMaxSize(MAX_CRITERIA, { message: `Bộ tiêu chí tối đa ${MAX_CRITERIA} tiêu chí` })
  @ValidateNested({ each: true })
  @Type(() => GreenCriterionInputDto)
  criteria: GreenCriterionInputDto[];
}
