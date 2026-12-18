export interface GenerationGate {
  tryAcquire(): Promise<(() => Promise<void>) | null>;
}
