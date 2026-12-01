export interface AccountRecoveryClaims {
  userId: string;
  requestedAt: Date;
}

export interface AccountRecoveryLinkProvider {
  createLink(userId: string, requestedAt: Date): Promise<string>;
  verifyToken(token: string): Promise<AccountRecoveryClaims | null>;
}
