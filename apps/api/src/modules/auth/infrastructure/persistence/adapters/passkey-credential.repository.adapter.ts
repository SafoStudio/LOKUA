import type { Repository } from 'typeorm';
import { AppError, isUniqueConstraintViolation } from '../../../../../common/index.js';
import type { PasskeyCredentialRepository, PasskeyCredential } from '../../../application/index.js';
import { PasskeyCredentialEntity } from '../entities/passkey-credential.entity.js';

export class PasskeyCredentialRepositoryAdapter implements PasskeyCredentialRepository {
  constructor(private readonly repository: Repository<PasskeyCredentialEntity>) {}

  async findByCredentialId(credentialId: string): Promise<PasskeyCredential | null> {
    const entity = await this.repository.findOne({
      where: { credentialId }
    });

    return entity ? this.toDomain(entity) : null;
  }

  async findByUserId(userId: string): Promise<PasskeyCredential[]> {
    const entities = await this.repository.find({
      where: { userId }
    });

    return entities.map((entity) => this.toDomain(entity));
  }

  async create(data: Omit<PasskeyCredential, 'id'>): Promise<void> {
    const entity = this.repository.create(data);
    try {
      await this.repository.save(entity);
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new AppError('Passkey already registered', 409);
      }
      throw error;
    }
  }

  async createForSession(
    data: Omit<PasskeyCredential, 'id'>,
    sessionVersion: string | null
  ): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const [account] = await manager.query<
        {
          session_version: string | null;
          status: string;
          email_verified: boolean;
        }[]
      >(
        `SELECT session_version, status, email_verified
       FROM users
       WHERE id = $1
       FOR UPDATE`,
        [data.userId]
      );

      if (account?.status !== 'ACTIVE' || account.session_version !== sessionVersion) {
        throw new AppError('Authentication required', 401);
      }

      if (!account.email_verified) {
        throw new AppError('Email verification required', 403);
      }

      await new PasskeyCredentialRepositoryAdapter(
        manager.getRepository(PasskeyCredentialEntity)
      ).create(data);
    });
  }

  async updateCounter(
    credentialId: string,
    previousCounter: string,
    counter: string
  ): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ counter })
      .where('credential_id = :credentialId AND counter = :previousCounter', {
        credentialId,
        previousCounter
      })
      .andWhere('(:counter::bigint > counter OR (counter = 0 AND :counter::bigint = 0))', {
        counter
      })
      .execute();
    return result.affected === 1;
  }

  async delete(credentialId: string): Promise<void> {
    await this.repository.delete({ credentialId });
  }

  async deleteByUserId(userId: string): Promise<void> {
    await this.repository.delete({ userId });
  }

  private toDomain(entity: PasskeyCredentialEntity): PasskeyCredential {
    return {
      id: entity.id,
      userId: entity.userId,
      credentialId: entity.credentialId,
      publicKey: entity.publicKey,
      counter: entity.counter,
      transports: entity.transports,
      backedUp: entity.backedUp
    };
  }
}
