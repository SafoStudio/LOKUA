import type { CreateUserData } from '../types/create-user-data.js';
import type { User } from '../../domain/index.js';
import type { TransactionContext } from '../../../../common/index.js';

export interface UserRepository {
  findByIdForUpdate(id: string, tx: TransactionContext): Promise<User | null>;
  findById(id: string, tx?: TransactionContext, lockForUpdate?: boolean): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  create(data: CreateUserData, tx?: TransactionContext): Promise<User>;
  markEmailVerified(id: string, tx?: TransactionContext): Promise<void>;
  setBirthDate(id: string, birthDate: Date, tx?: TransactionContext): Promise<User>;
}
