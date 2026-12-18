import type { ReportObjectType, ReportStatus } from '../index.js';

export interface ModerationReport {
  id: string;
  reporterId: string;
  objectType: ReportObjectType;
  objectId: string;
  reason: string;
  text: string;
  status: ReportStatus;
  assignedModeratorId: string | null;
  resolutionNotes: string | null;
  assignedAt: Date | null;
  resolvedAt: Date | null;
  resolvedBy: string | null;
  targetDigest: string | null;
  createdAt: Date;
  updatedAt: Date;
}
