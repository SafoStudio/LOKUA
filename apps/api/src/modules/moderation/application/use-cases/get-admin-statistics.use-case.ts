import { AppError } from '../../../../common/index.js';

export interface AdminStatistics {
  users: number;
  events: number;
  applications: number;
}

export interface AdminStatisticsReader {
  count(from: Date, to: Date): Promise<AdminStatistics>;
}

export class GetAdminStatisticsUseCase {
  constructor(private readonly statistics: AdminStatisticsReader) {}

  execute(from: Date, to: Date): Promise<AdminStatistics> {
    if (
      !Number.isFinite(from.getTime()) ||
      !Number.isFinite(to.getTime()) ||
      from.getUTCFullYear() < 1 ||
      to.getUTCFullYear() < 1 ||
      from >= to
    ) {
      throw new AppError('Statistics require a valid period ending after it starts', 400);
    }
    return this.statistics.count(from, to);
  }
}
