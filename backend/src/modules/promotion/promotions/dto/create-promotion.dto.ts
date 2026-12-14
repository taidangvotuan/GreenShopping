import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PromotionEligibility, PromotionType } from '../../../../generated/prisma/client';
import { trimString } from '../../../cart-order/checkout/dto/checkout.dto';

export class CreatePromotionDto {
  @Transform(trimString)
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/, {
    message: 'Mã voucher chỉ dùng chữ, số, dấu gạch ngang hoặc gạch dưới.',
  })
  code!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @IsEnum(PromotionType)
  type!: PromotionType;

  // Client cũ có thể bỏ qua các trường này. Khi sửa, giữ cấu hình hiện tại nếu không gửi.
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(PromotionEligibility)
  eligibility?: PromotionEligibility;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  minReferrals?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  perUserLimit?: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: 100,
    description: 'Green Score công khai tối thiểu của ít nhất một sản phẩm trong đơn. Gửi null để bỏ điều kiện.',
  })
  @IsOptional()
  @IsNumber({}, { message: 'Green Score phải là số.' })
  @Min(0, { message: 'Green Score phải từ 0 đến 100.' })
  @Max(100, { message: 'Green Score phải từ 0 đến 100.' })
  minGreenScore?: number | null;

  @IsInt()
  @Min(1)
  @Max(999_999_999_999)
  value!: number;

  @IsInt()
  @Min(0)
  @Max(999_999_999_999)
  minSubtotal!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999_999_999_999)
  maxDiscount?: number | null;

  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  startsAt!: string;

  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  endsAt!: string;

  @IsBoolean()
  active!: boolean;
}
