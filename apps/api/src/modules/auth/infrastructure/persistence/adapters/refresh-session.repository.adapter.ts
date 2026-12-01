import { randomUUID } from 'node:crypto';
import { IsNull, MoreThan } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import type { RefreshSession } from '../../../domain/index.js';
import type { RefreshSessionRepository } from '../../../application/index.js';
import { RefreshSessionEntity } from '../entities/refresh-session.entity.js';

export class RefreshSessionRepositoryAdapter implements RefreshSessionRepository {
  constructor(private readonly repository: Repository<RefreshSessionEntity>) {}

  async create(data: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    familyId?: string;
  }): Promise<void> {
    const entity = this.repository.create({
      id: data.id,
      userId: data.userId,
      tokenHash: data.tokenHash,
      expiresAt: data.expiresAt,
      familyId: data.familyId,
      revokedAt: null
    });

    await this.repository.save(entity);
  }

  async rotate(
    currentId: string,
    replacement: { id: string; userId: string; tokenHash: string; expiresAt: Date }
  ): Promise<boolean> {
    return this.repository.manager.transaction(async (manager) => {
      await this.lockUser(manager, replacement.userId);
      const repository = manager.getRepository(RefreshSessionEntity);
      const current = await repository.findOneBy({ id: currentId, userId: replacement.userId });
      if (!current) return false;
      const familyId = current.familyId ?? current.id;
      const now = new Date();
      const revoked = await repository.update(
        {
          id: currentId,
          userId: replacement.userId,
          revokedAt: IsNull(),
          expiresAt: MoreThan(now)
        },
        { revokedAt: now, rotatedAt: now, familyId }
      );

      if (revoked.affected !== 1) return false;

      await new RefreshSessionRepositoryAdapter(repository).create({ ...replacement, familyId });
      return true;
    });
  }

  async findById(id: string): Promise<RefreshSession | null> {
    const entity = await this.repository.findOne({
      where: { id }
    });

    return entity ? this.toDomain(entity) : null;
  }

  async revokeById(id: string): Promise<void> {
    await this.repository.update({ id }, { revokedAt: new Date() });
  }

  async revokeByTokenHash(tokenHash: string): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      const [candidate] = await manager.query<{ user_id: string }[]>(
        'SELECT user_id FROM refresh_sessions WHERE token_hash = $1',
        [tokenHash]
      );
      if (!candidate) return;

      await this.lockUser(manager, candidate.user_id);
      const [session] = await manager.query<
        { id: string; user_id: string; family_id: string | null }[]
      >('SELECT id, user_id, family_id FROM refresh_sessions WHERE token_hash = $1 FOR UPDATE', [
        tokenHash
      ]);
      if (!session) return;

      const sessions = manager.getRepository(RefreshSessionEntity);
      if (session.family_id) {
        await sessions.update(
          { userId: session.user_id, familyId: session.family_id, revokedAt: IsNull() },
          { revokedAt: new Date() }
        );
      } else {
        await sessions.update(
          { userId: session.user_id, id: session.id, revokedAt: IsNull() },
          { revokedAt: new Date() }
        );
      }
    });
  }

  async revokeAllByUserId(userId: string): Promise<void> {
    const revoke = async (manager: EntityManager) => {
      await manager.query('UPDATE users SET session_version = $2 WHERE id = $1', [
        userId,
        randomUUID()
      ]);
      await manager
        .getRepository(RefreshSessionEntity)
        .update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
    };
    const manager = this.repository.manager;
    if (manager.queryRunner?.isTransactionActive) {
      await revoke(manager);
      return;
    }
    await manager.transaction(revoke);
  }

  async revokeFamily(userId: string, familyId: string): Promise<void> {
    await this.repository.manager.transaction(async (manager) => {
      await this.lockUser(manager, userId);
      await manager
        .getRepository(RefreshSessionEntity)
        .update({ userId, familyId, revokedAt: IsNull() }, { revokedAt: new Date() });
    });
  }

  private async lockUser(manager: EntityManager, userId: string): Promise<void> {
    await manager.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
  }

  private toDomain(entity: RefreshSessionEntity): RefreshSession {
    return {
      id: entity.id,
      userId: entity.userId,
      tokenHash: entity.tokenHash,
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      revokedAt: entity.revokedAt,
      ...(entity.rotatedAt ? { rotatedAt: entity.rotatedAt } : {}),
      ...(entity.familyId ? { familyId: entity.familyId } : {})
    };
  }
}
