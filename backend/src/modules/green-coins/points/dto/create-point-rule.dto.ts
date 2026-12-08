import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

/** PUT /green-points/rules — ADMIN công bố phiên bản quy tắc tích điểm mới (khớp CHECK chk_green_point_rule_values). */
export class CreatePointRuleDto {
  @ApiProperty({ example: 10_000, description: 'Số tiền hàng thực trả (₫) cho 1 điểm gốc.' })
  @IsInt()
  @Min(1_000)
  @Max(10_000_000)
  vndPerPoint!: number;

  @ApiProperty({ example: 150, description: 'Hệ số nhân (%) khi giao GREEN, 100 = không thưởng.' })
  @IsInt()
  @Min(100)
  @Max(500)
  greenMultiplierPct!: number;

  @ApiProperty({ example: 5, description: 'Điểm thưởng cố định khi chọn bao bì xanh.' })
  @IsInt()
  @Min(0)
  @Max(1_000)
  ecoPackagingBonus!: number;
}
