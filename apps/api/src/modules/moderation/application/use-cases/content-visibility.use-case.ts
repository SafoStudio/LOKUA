import { AppError } from '../../../../common/index.js';
import type { UnitOfWork } from '../../../../common/index.js';
import type { AuthUser, AuthUserProvider } from '../../../users/index.js';
import type { ModerationStorePort, AuditLogger } from '../index.js';
import { requireCurrentAdmin } from '../current-admin.js';
import type { ContentType } from '../../domain/index.js';
import type { ReportWorkflow } from '../services/report-workflow.service.js';

export class ContentVisibilityUseCase {
  constructor(
    private readonly store: ModerationStorePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLogger,
    private readonly users: AuthUserProvider,
    private readonly workflow: ReportWorkflow
  ) {}

  visibility(
    admin: AuthUser,
    type: ContentType,
    id: string,
    hidden: boolean,
    reason: string,
    ip: string | null,
    reportId?: string
  ) {
    return this.unitOfWork.run(async (tx) => {
      await requireCurrentAdmin(this.users, admin, tx);
      const report = reportId ? await this.store.find(reportId, tx) : null;
      if (reportId && (!report || report.objectType !== type || report.objectId !== id)) {
        throw new AppError('Report not found for this content', 404);
      }
      if (report && (!hidden || report.status === 'REJECTED')) {
        throw new AppError('Report cannot be resolved by this action', 409);
      }
      const target = await this.store.target(type, id, tx);
      if (!target?.eventId) throw new AppError('Content not found', 404);
      const previous = await this.store.visibility(type, id, target.eventId, hidden, tx);
      if (previous === undefined) throw new AppError('Content not found', 404);
      if (report?.status === 'RESOLVED' && !previous) {
        throw new AppError('Closed reports cannot be reused after restoration', 409);
      }
      if (previous !== hidden) {
        await this.audit.log(
          {
            actorId: admin.id,
            action: hidden ? 'CONTENT_HIDDEN' : 'CONTENT_RESTORED',
            targetType: type,
            targetId: id,
            beforeState: { isHiddenByAdmin: previous },
            afterState: { isHiddenByAdmin: hidden },
            reason,
            ip
          },
          tx
        );
      }
      if (report && report.status !== 'RESOLVED') {
        await this.workflow.transition(report, 'RESOLVED', admin.id, reason, ip, tx, true);
      }
      return { id, isHiddenByAdmin: hidden };
    });
  }
}
