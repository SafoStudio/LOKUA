export interface PasskeyCredential {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: Buffer;
  counter: string;
  transports: string[] | null;
  backedUp: boolean;
}

export interface PasskeyCredentialRepository {
  findByCredentialId(credentialId: string): Promise<PasskeyCredential | null>;

  findByUserId(userId: string): Promise<PasskeyCredential[]>;

  create(data: Omit<PasskeyCredential, 'id'>): Promise<void>;

  createForSession(
    data: Omit<PasskeyCredential, 'id'>,
    sessionVersion: string | null
  ): Promise<void>;

  updateCounter(credentialId: string, previousCounter: string, counter: string): Promise<boolean>;

  delete(credentialId: string): Promise<void>;

  deleteByUserId(userId: string): Promise<void>;
}
