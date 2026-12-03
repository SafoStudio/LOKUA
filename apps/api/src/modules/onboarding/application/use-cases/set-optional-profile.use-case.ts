import type { UserOnboardingProvider } from '../../../users/index.js';
import { AppError } from '../../../../common/index.js';
import type { UnitOfWork } from '../../../../common/index.js';
import type { AuditLogger, TextModeration } from '../../../moderation/index.js';
import type { OnboardingStateRepository } from '../ports/onboarding-state.repository.js';
import type { OnboardingContext } from '../types/context.js';
import type { OnboardingState } from '../../domain/index.js';
import {
  OnboardingAlreadyCompletedError,
  OnboardingStepOutOfOrderError
} from '../../domain/index.js';
import { ensureOnboardingState } from './ensure-onboarding-state.js';
import { advanceStep } from '../../domain/advance-step.js';
import { optionalProfileSchema } from '../optional-profile.schema.js';

export class SetOptionalProfileUseCase {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly stateRepository: OnboardingStateRepository,
    private readonly onboardingUsers: UserOnboardingProvider,
    private readonly audit: AuditLogger,
    private readonly textModeration?: TextModeration
  ) {}

  async execute(
    context: OnboardingContext,
    data: {
      bio?: unknown;
      languages?: unknown;
      socialLinks?: unknown;
    }
  ): Promise<OnboardingState> {
    if (context.user.onboardingCompleted) {
      throw new OnboardingAlreadyCompletedError();
    }

    const parsed = optionalProfileSchema.safeParse(data);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const status = issue.code === 'too_big' && issue.path[0] === 'bio' ? 422 : 400;
      throw new AppError(issue.message, status);
    }
    const patch = parsed.data;
    if (patch.bio === '') patch.bio = null;
    await this.textModeration?.assertAllowed(context.user.id, patch);

    return this.unitOfWork.run(async (tx) => {
      await this.onboardingUsers.lockActiveAccount(context.user.id, tx);
      const state = await ensureOnboardingState(this.stateRepository, context.user.id, tx);

      if (!state.completedSteps.includes('INTERESTS')) {
        throw new OnboardingStepOutOfOrderError('INTERESTS', state.currentStep);
      }

      await this.onboardingUsers.applyOptionalProfile(context.user.id, patch, tx);

      const updated = await this.stateRepository.updateStep(
        state.id,
        {
          bio: patch.bio !== undefined ? patch.bio : state.bio,
          languages: patch.languages !== undefined ? patch.languages : state.languages,
          socialLinks: patch.socialLinks !== undefined ? patch.socialLinks : state.socialLinks,
          ...advanceStep(state, 'OPTIONAL')
        },
        tx
      );

      await this.audit.log(
        {
          actorId: context.user.id,
          action: 'ONBOARDING_STEP_OPTIONAL',
          targetType: 'USER',
          targetId: context.user.id,
          afterState: patch,
          ip: context.ip
        },
        tx
      );

      return updated;
    });
  }
}
