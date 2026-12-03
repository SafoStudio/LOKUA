import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../src/common/index.js';
import { EventManagementService } from '../../../src/modules/events/application/services/event-management.service.js';
import { EventDiscussionService } from '../../../src/modules/events/application/services/event-discussion.service.js';
import { EventReviewService } from '../../../src/modules/events/application/services/event-review.service.js';
import { EventParticipationService } from '../../../src/modules/events/application/services/event-participation.service.js';
import { ProfileSettingsService } from '../../../src/modules/users/application/services/profile-settings.service.js';
import { SetProfileUseCase } from '../../../src/modules/onboarding/application/use-cases/set-profile.use-case.js';
import { SetOptionalProfileUseCase } from '../../../src/modules/onboarding/application/use-cases/set-optional-profile.use-case.js';
import { CompleteOnboardingUseCase } from '../../../src/modules/onboarding/application/use-cases/complete-onboarding.use-case.js';
import { CreateLocationUseCase } from '../../../src/modules/geolocation/application/use-cases/create-location.use-case.js';
import { createMockAuthUser } from '../../fixtures/users.fixture.js';
import { createOnboardingState } from '../onboarding/helpers/fixtures.js';

describe('All user text writes pass through moderation before database mutations', () => {
  it('rejects event content, cancellation reasons, discussion posts/replies/edits, reviews and participation messages', async () => {
    const user = createMockAuthUser();
    const unit = { run: vi.fn() };
    const moderation = { assertAllowed: vi.fn().mockRejectedValue(new AppError('Rejected', 422)) };
    const unused = undefined as never;
    const clock = () => new Date();
    const events = new EventManagementService(
      unused,
      unit,
      unused,
      unused,
      unused,
      unused,
      clock,
      undefined,
      undefined,
      moderation
    );
    const comments = new EventDiscussionService(
      unused,
      unused,
      unit,
      unused,
      unused,
      unused,
      unused,
      clock,
      undefined,
      moderation
    );
    const reviews = new EventReviewService(
      unused,
      unused,
      unused,
      unused,
      unit,
      unused,
      unused,
      unused,
      unused,
      clock,
      undefined,
      moderation
    );
    const participation = new EventParticipationService(
      unused,
      unit,
      unused,
      unused,
      unused,
      clock,
      undefined,
      moderation
    );
    const writes = [
      () => events.create(user, { title: 'Title', description: 'Text' } as never),
      () => events.cancel(user, 'event', 'Reason'),
      () => comments.create(user, 'event', 'Text'),
      () => comments.create(user, 'event', 'Text', 'parent'),
      () => comments.edit(user, 'event', 'comment', 'Text'),
      () => reviews.create(user, 'event', 4, 'Text'),
      () => reviews.edit(user, 'event', 'review', { text: 'Text' }),
      () => reviews.reply(user, 'event', 'review', 'Text'),
      () => participation.join(user, 'event', 'Text'),
      () => participation.remove(user, 'event', 'person', 'Reason')
    ];
    for (const write of writes) await expect(write()).rejects.toMatchObject({ statusCode: 422 });
    expect(moderation.assertAllowed).toHaveBeenCalledTimes(writes.length);
    expect(unit.run).not.toHaveBeenCalled();
  });

  it('checks profile setup, optional fields and final onboarding publication before writing', async () => {
    const user = createMockAuthUser({ onboardingCompleted: false });
    const context = { user, ip: null };
    const unit = { run: vi.fn() };
    const unused = undefined as never;
    const moderation = { assertAllowed: vi.fn().mockRejectedValue(new AppError('Rejected', 422)) };
    const state = {
      findByUserId: vi.fn().mockResolvedValue(createOnboardingState({ name: 'Name', bio: 'Bio' }))
    };
    const settings = new ProfileSettingsService({ update: vi.fn() }, unused, unused, moderation);
    const profile = new SetProfileUseCase(unit, unused, unused, unused, unused, moderation);
    const optional = new SetOptionalProfileUseCase(unit, unused, unused, unused, moderation);
    const complete = new CompleteOnboardingUseCase(
      unit,
      state as never,
      unused,
      unused,
      moderation
    );
    await expect(settings.update(user.id, { name: 'Name', bio: 'Bio' })).rejects.toMatchObject({
      statusCode: 422
    });
    await expect(
      profile.execute(context, { name: 'Name', mainPhotoUrl: 'https://example.com/photo' })
    ).rejects.toMatchObject({ statusCode: 422 });
    await expect(optional.execute(context, { bio: 'Bio' })).rejects.toMatchObject({
      statusCode: 422
    });
    await expect(complete.execute(context)).rejects.toMatchObject({ statusCode: 422 });
    expect(unit.run).not.toHaveBeenCalled();
  });

  it('checks location names and addresses before saving user-created places', async () => {
    const create = vi.fn();
    const moderation = { assertAllowed: vi.fn().mockRejectedValue(new AppError('Rejected', 422)) };
    const locations = new CreateLocationUseCase(
      { create } as never,
      { findById: async () => ({ isActive: true, countryCode: 'UA' }) } as never,
      { findByCode: async () => ({ code: 'UA' }) } as never,
      { findById: async () => ({ status: 'ACTIVE' }) } as never,
      moderation
    );
    await expect(
      locations.execute({
        name: 'Place',
        address: 'Street',
        cityId: 'city',
        districtId: null,
        createdBy: 'user',
        exactCoordinates: { latitude: 50, longitude: 30 }
      })
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['publish', 'update'] as const)(
    'rejects concurrent text changes before %s',
    async (operation) => {
      const user = createMockAuthUser();
      const snapshot = {
        id: 'event',
        organizerId: user.id,
        status: 'DRAFT',
        title: 'Original',
        description: 'Safe'
      };
      const locked = {
        findOwned: vi.fn().mockResolvedValue({ ...snapshot, description: 'Changed concurrently' }),
        readTags: async () => [],
        lockOrganizer: async () => {},
        save: vi.fn()
      };
      const events = {
        findOwned: async () => snapshot,
        readTags: async () => [],
        inTransaction: () => locked
      };
      const unit = { run: async <T>(fn: (tx: never) => Promise<T>) => fn(undefined as never) };
      const moderation = { assertAllowed: vi.fn().mockResolvedValue(undefined) };
      const users = { findById: async () => user };
      const service = new EventManagementService(
        events as never,
        unit,
        undefined as never,
        users as never,
        undefined as never,
        undefined as never,
        () => new Date(),
        undefined,
        undefined,
        moderation
      );
      await expect(
        operation === 'publish'
          ? service.publish(user, 'event')
          : service.update(user, 'event', { title: 'New title' })
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(moderation.assertAllowed).toHaveBeenCalledOnce();
      expect(locked.save).not.toHaveBeenCalled();
    }
  );
});
