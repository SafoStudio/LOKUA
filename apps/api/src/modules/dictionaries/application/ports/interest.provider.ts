export type Interest = {
  id: string;
  name: string;
  isActive: boolean;
};

export interface InterestProvider {
  findById(id: string): Promise<Interest | null>;
  findActiveByIds(ids: string[], tx?: TransactionContext): Promise<Interest[]>;
  listActive(): Promise<Interest[]>;
}
import type { TransactionContext } from '../../../../common/index.js';
