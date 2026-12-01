import type { OnboardingState } from './models/onboarding-state.js';
import type { OnboardingStep } from './types/onboarding-step.js';

export const ONBOARDING_STEP_ORDER: readonly OnboardingStep[] = [
  'DATE_OF_BIRTH',
  'PROFILE',
  'CITY',
  'INTERESTS',
  'OPTIONAL',
  'COMPLETED'
];

export function isStepAfter(current: OnboardingStep, target: OnboardingStep): boolean {
  return ONBOARDING_STEP_ORDER.indexOf(target) > ONBOARDING_STEP_ORDER.indexOf(current);
}

export function advanceStep(state: OnboardingState, step: Exclude<OnboardingStep, 'COMPLETED'>) {
  const next = ONBOARDING_STEP_ORDER[ONBOARDING_STEP_ORDER.indexOf(step) + 1];
  return {
    currentStep: isStepAfter(state.currentStep, next) ? next : state.currentStep,
    completedSteps: state.completedSteps.includes(step)
      ? state.completedSteps
      : [...state.completedSteps, step]
  };
}
