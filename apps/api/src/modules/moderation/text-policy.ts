// Bump the revision when editing the prompt, normalization or local rules.
export const policy = {
  revision: 4,
  model: 'qwen3:1.7b-q4_K_M',
  maxCharacters: 8000,
  batchSize: 1000,
  overlap: 200,
  context: 4096,
  predict: 512,
  timeoutMs: 60_000,
  maxResponseBytes: 128 * 1024,
  maxMessageLength: 16_384,
  cacheHours: 24,
  budget: 20,
  windowMinutes: 10,
  failureThreshold: 3,
  cooldownMs: 30_000
} as const;
