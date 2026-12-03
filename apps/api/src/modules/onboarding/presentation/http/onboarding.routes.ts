import { Router } from 'express';
import type { RequestHandler } from 'express';
import { requireOnboardingInProgress } from './onboarding.middleware.js';
import type { OnboardingController } from './onboarding.controller.js';

interface OnboardingRouterDependencies {
  requireAuth: RequestHandler;
  controller: OnboardingController;
}

export function createOnboardingRouter({ requireAuth, controller }: OnboardingRouterDependencies) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  }, requireAuth);

  router.get('/state', controller.getState);

  router.post('/date-of-birth', requireOnboardingInProgress, controller.applyDateOfBirth);

  router.post('/profile', requireOnboardingInProgress, controller.applyProfile);

  router.post('/city', requireOnboardingInProgress, controller.applyCity);

  router.post('/interests', requireOnboardingInProgress, controller.applyInterests);

  router.post('/optional', requireOnboardingInProgress, controller.applyOptionalProfile);

  router.post('/complete', requireOnboardingInProgress, controller.complete);

  return router;
}
