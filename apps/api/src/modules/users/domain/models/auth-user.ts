import type { UserRole, UserStatus } from '../index.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  role: UserRole;
  status: UserStatus;
  onboardingCompleted: boolean;
  birthDate: Date | null;
  sessionVersion?: string;
}
