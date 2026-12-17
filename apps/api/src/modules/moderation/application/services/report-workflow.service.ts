import { AppError } from '../../../../common/index.js';
import type { TransactionContext } from '../../../../common/index.js';
import type { ModerationReport, ReportStatus } from '../../domain/index.js';
import { canTransitionReport } from '../../domain/report-transition.js';
import type { AuditLogger, ModerationStorePort } from '../index.js';

export class ReportWorkflow {
  constructor(
    private readonly store: ModerationStorePort,
    private readonly audit: AuditLogger,
    private readonly clock: () => Date
  ) {}

  async takeOver(
    report: ModerationReport,
    actorId: string,
    reason: string,
    ip: string | null,
    tx: TransactionContext
  ) {
    if (report.status !== 'IN_PROGRESS' || report.assignedModeratorId === actorId) {
      throw new AppError('Report cannot be reassigned', 409);
    }
    const previous = report.assignedModeratorId;
    const saved = await this.store.save(
      { ...report, assignedModeratorId: actorId, assignedAt: this.clock() },
      tx
    );
    await this.audit.log(
      {
        actorId,
        action: 'REPORT_REASSIGNED',
        targetType: 'REPORT',
        targetId: report.id,
        beforeState: { assignedModeratorId: previous },
        afterState: { assignedModeratorId: actorId },
        reason,
        ip
      },
      tx
    );
    return saved;
  }

  async transition(
    report: ModerationReport,
    status: Exclude<ReportStatus, 'NEW'>,
    actorId: string,
    notes: string | null,
    ip: string | null,
    tx: TransactionContext,
    viaHide = false
  ) {
    if (!canTransitionReport(report.status, status, viaHide)) {
      throw new AppError('Report status transition is not allowed', 409);
    }
    if (report.assignedModeratorId && report.assignedModeratorId !== actorId) {
      throw new AppError('Take ownership before resolving this report', 409);
    }
    const now = this.clock();
    const closing = status !== 'IN_PROGRESS';
    const saved = await this.store.save(
      {
        ...report,
        status,
        assignedModeratorId: report.assignedModeratorId ?? actorId,
        assignedAt: report.assignedModeratorId ? report.assignedAt : now,
        resolvedBy: closing ? actorId : null,
        resolvedAt: closing ? now : null,
        resolutionNotes: notes
      },
      tx
    );
    await this.audit.log(
      {
        actorId,
        action:
          status === 'IN_PROGRESS'
            ? 'REPORT_STARTED'
            : status === 'REJECTED'
              ? 'REPORT_REJECTED'
              : 'REPORT_RESOLVED',
        targetType: 'REPORT',
        targetId: report.id,
        beforeState: { status: report.status },
        afterState: { status },
        reason: notes,
        ip
      },
      tx
    );
    return saved;
  }
}
