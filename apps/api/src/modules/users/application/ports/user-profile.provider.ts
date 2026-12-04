import type { UserProfile } from '../index.js';

export interface UserProfileProvider {
  findByUserId(userId: string): Promise<UserProfile | null>;
  findByUserIds(userIds: readonly string[]): Promise<Map<string, UserProfile>>;
}
