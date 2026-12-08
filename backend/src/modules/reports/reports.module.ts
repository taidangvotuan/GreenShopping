import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

/** UC-14 báo cáo thống kê, UC-21 giám sát: chỉ đọc, tính từ đơn con hiệu lực + carbon_metric + sổ cái điểm. */
@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
