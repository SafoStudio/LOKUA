import { AppError } from '../../../../common/index.js';
import type { AccessService, AuthUser, UserBlockProvider } from '../../../users/index.js';
import type { MyEventsQuery, MyEventsRepository } from '../ports/my-events.repository.js';

export class GetMyEventsUseCase {
  constructor(
    private readonly events: MyEventsRepository,
    private readonly access: AccessService,
    private readonly blocks: UserBlockProvider,
    private readonly clock: () => Date
  ) {}

  async execute(user: AuthUser, query: MyEventsQuery) {
    if (this.access.isBlocked(user)) throw new AppError('Account is blocked', 403);

    const now = this.clock();
    return this.events.findMyEvents({
      ...query,
      userId: user.id,
      now,
      includeHidden: this.access.canAccessAdmin(user, 'ADMIN'),
      blockedOrganizerIds: await this.blocks.listBlockerIds(user.id),
      ageRestrictions: this.access.visibleEventAgeRestrictions(user, now)
    });
  }
}
