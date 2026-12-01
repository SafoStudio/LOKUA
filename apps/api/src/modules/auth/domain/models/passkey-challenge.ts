export type PasskeyChallengeType =
  | 'SIGNUP'
  | 'SIGNUP_EMAIL'
  | 'REGISTRATION'
  | 'AUTHENTICATION'
  | 'ENROLLMENT_EMAIL'
  | 'DELETION_EMAIL';

export interface PasskeyChallenge {
  id: string;
  challenge: string;
  type: PasskeyChallengeType;
  userId: string | null;
  email: string | null;
  name: string | null;
  sessionVersion?: string | null;
  signupVerificationId?: string | null;
  expiresAt: Date;
  createdAt: Date;
}
