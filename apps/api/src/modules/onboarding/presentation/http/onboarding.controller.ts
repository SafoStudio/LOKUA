import type { Request, Response } from 'express';
import { validateRequest } from '../../../../middlewares/index.js';
import type {
  SetDateOfBirthUseCase,
  SetProfileUseCase,
  SetCityUseCase,
  SetInterestsUseCase,
  SetOptionalProfileUseCase,
  CompleteOnboardingUseCase,
  GetOnboardingStateUseCase
} from '../../application/index.js';
import {
  dateOfBirthSchema,
  profileSchema,
  citySchema,
  interestsSchema,
  optionalProfileSchema
} from './onboarding.schema.js';
import { toOnboardingContext } from './onboarding-context.js';
import { toOnboardingStateView } from './onboarding-state.view.js';

interface OnboardingControllerDependencies {
  setDateOfBirth: Pick<SetDateOfBirthUseCase, 'execute'>;
  setProfile: Pick<SetProfileUseCase, 'execute'>;
  setCity: Pick<SetCityUseCase, 'execute'>;
  setInterests: Pick<SetInterestsUseCase, 'execute'>;
  setOptionalProfile: Pick<SetOptionalProfileUseCase, 'execute'>;
  completeOnboarding: Pick<CompleteOnboardingUseCase, 'execute'>;
  getOnboardingState: Pick<GetOnboardingStateUseCase, 'execute'>;
}

export function createOnboardingController({
  setDateOfBirth,
  setProfile,
  setCity,
  setInterests,
  setOptionalProfile,
  completeOnboarding,
  getOnboardingState
}: OnboardingControllerDependencies) {
  return {
    async getState(req: Request, res: Response): Promise<void> {
      const state = await getOnboardingState.execute(toOnboardingContext(req));
      res.status(200).json({ data: toOnboardingStateView(state) });
    },

    applyDateOfBirth: validateRequest({ body: dateOfBirthSchema }, async (req, res, { body }) => {
      const state = await setDateOfBirth.execute(toOnboardingContext(req), body.birthDate);
      res.status(200).json({ data: toOnboardingStateView(state) });
    }),

    applyProfile: validateRequest({ body: profileSchema }, async (req, res, { body }) => {
      const state = await setProfile.execute(toOnboardingContext(req), body);
      res.status(200).json({ data: toOnboardingStateView(state) });
    }),

    applyCity: validateRequest({ body: citySchema }, async (req, res, { body }) => {
      const state = await setCity.execute(toOnboardingContext(req), body);
      res.status(200).json({ data: toOnboardingStateView(state) });
    }),

    applyInterests: validateRequest({ body: interestsSchema }, async (req, res, { body }) => {
      const state = await setInterests.execute(toOnboardingContext(req), body);
      res.status(200).json({ data: toOnboardingStateView(state) });
    }),

    applyOptionalProfile: validateRequest(
      { body: optionalProfileSchema },
      async (req, res, { body }) => {
        const state = await setOptionalProfile.execute(toOnboardingContext(req), body);
        res.status(200).json({ data: toOnboardingStateView(state) });
      }
    ),

    async complete(req: Request, res: Response): Promise<void> {
      const state = await completeOnboarding.execute(toOnboardingContext(req));
      res.status(200).json({ data: toOnboardingStateView(state) });
    }
  };
}

export type OnboardingController = ReturnType<typeof createOnboardingController>;
