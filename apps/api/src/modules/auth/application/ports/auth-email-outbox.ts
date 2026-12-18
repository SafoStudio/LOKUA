export interface AuthEmailOutbox {
  signup(data: {
    email: string;
    token: string;
    expiresAt: Date;
    next?: string | undefined;
  }): Promise<void>;
  passwordReset(data: {
    email: string;
    token: string;
    expiresAt: Date;
    context: { ip: string | null; userAgent: string | null };
  }): Promise<void>;
}
