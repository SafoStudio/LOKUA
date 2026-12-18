import type { ReportsUseCase } from './reports.use-case.js';
import type { ContentVisibilityUseCase } from './content-visibility.use-case.js';
import type { AccountModerationUseCase } from './account-moderation.use-case.js';

export interface ModerationUseCase {
  reports: ReportsUseCase;
  content: ContentVisibilityUseCase;
  accounts: AccountModerationUseCase;
}
