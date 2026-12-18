import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CompleteOnboardingUseCase } from '../../../../src/modules/onboarding/application/index.js';
import {
  OnboardingAlreadyCompletedError,
  OnboardingIncompleteError
} from '../../../../src/modules/onboarding/domain/index.js';
import {
  createMockStateRepository,
  createMockUserOnboardingProvider,
  createMockAuditLogger,
  createMockUnitOfWork
} from '../../../helpers/mock-ports.js';
import { createMockAuthUser } from '../../../fixtures/users.fixture.js';
import {
  createMockOnboardingState,
  withCompletedSteps
} from '../../../fixtures/onboarding.fixture.js';

describe('CompleteOnboardingUseCase', () => {
  let stateRepository: ReturnType<typeof createMockStateRepository>;
  let onboardingUsers: ReturnType<typeof createMockUserOnboardingProvider>;
  let audit: ReturnType<typeof createMockAuditLogger>;
  let unitOfWork: ReturnType<typeof createMockUnitOfWork>;
  let useCase: CompleteOnboardingUseCase;

  beforeEach(() => {
    stateRepository = createMockStateRepository();
    onboardingUsers = createMockUserOnboardingProvider();
    vi.mocked(onboardingUsers.lockActiveAccount).mockResolvedValue({
      birthDate: new Date('1995-05-15')
    });
    audit = createMockAuditLogger();
    unitOfWork = createMockUnitOfWork();
    useCase = new CompleteOnboardingUseCase(unitOfWork, stateRepository, onboardingUsers, audit, {
      assertAllowed: vi.fn()
    });
  });

  it('completes onboarding with all mandatory steps', async () => {
    const state = createMockOnboardingState(
      withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS', 'OPTIONAL')
    );
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(state);
    vi.mocked(stateRepository.updateStep).mockResolvedValueOnce({
      ...state,
      currentStep: 'COMPLETED',
      completedAt: new Date()
    });

    const result = await useCase.execute({ user: createMockAuthUser(), ip: null });

    expect(result.currentStep).toBe('COMPLETED');
    expect(result.completedAt).not.toBeNull();
    expect(unitOfWork.run).toHaveBeenCalledTimes(1);
    expect(onboardingUsers.completeOnboarding).toHaveBeenCalledWith('user-1', expect.anything());
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ONBOARDING_COMPLETED' }),
      expect.anything()
    );
  });

  it('rejects completion when the current birth date is below the minimum age', async () => {
    vi.mocked(onboardingUsers.lockActiveAccount).mockResolvedValueOnce({ birthDate: new Date() });
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(
      createMockOnboardingState(withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS'))
    );

    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).rejects.toMatchObject({
      statusCode: 422
    });
    expect(onboardingUsers.completeOnboarding).not.toHaveBeenCalled();
  });

  it('works without OPTIONAL step (it is optional)', async () => {
    const state = createMockOnboardingState(
      withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS')
    );
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(state);
    vi.mocked(stateRepository.updateStep).mockResolvedValueOnce({
      ...state,
      currentStep: 'COMPLETED',
      completedAt: new Date()
    });

    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).resolves.toBeDefined();
  });

  it('throws 422 with missing steps list', async () => {
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(
      createMockOnboardingState(withCompletedSteps('DATE_OF_BIRTH', 'PROFILE'))
    );
    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).rejects.toThrow(
      OnboardingIncompleteError
    );
  });

  it('throws 409 if already completed', async () => {
    await expect(
      useCase.execute({ user: createMockAuthUser({ onboardingCompleted: true }), ip: null })
    ).rejects.toThrow(OnboardingAlreadyCompletedError);
  });

  it('throws 400 if state not found', async () => {
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(null);
    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).rejects.toMatchObject({
      statusCode: 400
    });
  });

  it('propagates audit.log failure through the transaction', async () => {
    const state = createMockOnboardingState(
      withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS')
    );
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(state);
    vi.mocked(stateRepository.updateStep).mockResolvedValueOnce(state);
    vi.mocked(audit.log).mockRejectedValueOnce(new Error('audit failure'));

    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).rejects.toThrow(
      'audit failure'
    );
  });

  it('rejects a stale authenticated request if the state was already completed', async () => {
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(
      createMockOnboardingState({
        ...withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS'),
        completedAt: new Date()
      })
    );
    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).rejects.toThrow(
      OnboardingAlreadyCompletedError
    );
    expect(onboardingUsers.completeOnboarding).not.toHaveBeenCalled();
  });

  it('checks profile text before opening the transaction and completes the checked snapshot', async () => {
    const state = createMockOnboardingState({
      ...withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS'),
      name: 'Name',
      bio: 'Bio',
      languages: ['uk'],
      socialLinks: { site: 'https://example.com' }
    });
    vi.mocked(stateRepository.findByUserId).mockResolvedValue(state);
    vi.mocked(stateRepository.updateStep).mockResolvedValue(state);
    const moderation = {
      assertAllowed: vi.fn(async () => {
        expect(unitOfWork.run).not.toHaveBeenCalled();
      })
    };
    useCase = new CompleteOnboardingUseCase(
      unitOfWork,
      stateRepository,
      onboardingUsers,
      audit,
      moderation
    );
    await useCase.execute({ user: createMockAuthUser(), ip: null });
    expect(moderation.assertAllowed).toHaveBeenCalledWith('user-1', {
      name: 'Name',
      bio: 'Bio',
      languages: ['uk'],
      socialLinks: { site: 'https://example.com' }
    });
    expect(onboardingUsers.completeOnboarding).toHaveBeenCalledOnce();
  });

  it('rejects a profile edited while moderation was checking its snapshot', async () => {
    const state = createMockOnboardingState({
      ...withCompletedSteps('DATE_OF_BIRTH', 'PROFILE', 'CITY', 'INTERESTS'),
      name: 'Before'
    });
    vi.mocked(stateRepository.findByUserId)
      .mockResolvedValueOnce(state)
      .mockResolvedValueOnce({ ...state, name: 'After' });
    useCase = new CompleteOnboardingUseCase(unitOfWork, stateRepository, onboardingUsers, audit, {
      assertAllowed: vi.fn().mockResolvedValue(undefined)
    });
    await expect(useCase.execute({ user: createMockAuthUser(), ip: null })).rejects.toMatchObject({
      statusCode: 409
    });
    expect(onboardingUsers.completeOnboarding).not.toHaveBeenCalled();
    expect(stateRepository.updateStep).not.toHaveBeenCalled();
  });
});
