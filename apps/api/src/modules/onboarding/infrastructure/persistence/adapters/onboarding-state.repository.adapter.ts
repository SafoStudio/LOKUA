import type { Repository } from 'typeorm';
import type {
  OnboardingStateRepository,
  UpdateOnboardingStepData
} from '../../../application/index.js';
import type { OnboardingState } from '../../../domain/index.js';
import { OnboardingStateEntity } from '../entities/onboarding-state.entity.js';
import type { TransactionContext } from '../../../../../common/index.js';
import { toEntityManager } from '../../../../../common/index.js';

export class OnboardingStateRepositoryAdapter implements OnboardingStateRepository {
  constructor(private readonly repo: Repository<OnboardingStateEntity>) {}

  async findByUserId(userId: string, tx?: TransactionContext): Promise<OnboardingState | null> {
    const repo = this.getRepo(tx);
    const entity = await repo.findOne({
      where: { userId },
      ...(tx ? { lock: { mode: 'pessimistic_write' as const } } : {})
    });
    return entity ? this.toDomain(entity) : null;
  }

  async findById(id: string, tx?: TransactionContext): Promise<OnboardingState | null> {
    const repo = this.getRepo(tx);
    const entity = await repo.findOne({ where: { id } });
    return entity ? this.toDomain(entity) : null;
  }

  async create(userId: string, tx?: TransactionContext): Promise<OnboardingState> {
    const repo = this.getRepo(tx);
    await repo
      .createQueryBuilder()
      .insert()
      .values({ userId, currentStep: 'DATE_OF_BIRTH', completedSteps: [] })
      .orIgnore()
      .execute();
    const state = await this.findByUserId(userId, tx);
    if (!state) throw new Error(`Onboarding state for user ${userId} not found after insert`);
    return state;
  }

  async updateStep(
    id: string,
    data: UpdateOnboardingStepData,
    tx?: TransactionContext
  ): Promise<OnboardingState> {
    const repo = this.getRepo(tx);
    const result = await repo.update(id, data);
    if (!result.affected) throw new Error(`OnboardingState ${id} not found`);
    // Read through TypeORM so the date-only transformer is applied to the updated state.
    return this.toDomain(await repo.findOneByOrFail({ id }));
  }

  private getRepo(tx?: TransactionContext): Repository<OnboardingStateEntity> {
    return tx ? toEntityManager(tx).getRepository(OnboardingStateEntity) : this.repo;
  }

  private toDomain(entity: OnboardingStateEntity): OnboardingState {
    return {
      id: entity.id,
      userId: entity.userId,
      currentStep: entity.currentStep,
      completedSteps: entity.completedSteps,
      dateOfBirth: entity.dateOfBirth,
      name: entity.name,
      mainPhotoUrl: entity.mainPhotoUrl,
      cityId: entity.cityId,
      interestIds: entity.interestIds,
      bio: entity.bio,
      languages: entity.languages,
      socialLinks: entity.socialLinks,
      completedAt: entity.completedAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    };
  }
}
