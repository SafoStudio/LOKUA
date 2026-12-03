import { createHash } from 'node:crypto';
import { AppError, logger } from '../../../../common/index.js';
import type { AssistantGenerationGate } from '../../../assistant/infrastructure/persistence/postgres-assistant-generation-gate.js';
import type {
  ModerationFields,
  TextModeration,
  TextModerationStore,
  TextVerdict
} from '../ports/text-moderation.js';
import { TextModerationError } from '../text-moderation-error.js';
import { findDirectThreats } from '../../domain/direct-threats.js';

// Bump on any policy, prompt, normalization, or classifier change to invalidate verdicts.
export const textPolicyVersion = 'lokua-text-v1-qwen3-1.7b';
export type TextClassifier = (fields: Readonly<Record<string, string>>) => Promise<TextVerdict>;

export function normalizeModerationFields(fields: ModerationFields): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [field, value] of Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))) {
    if (value === null || value === undefined) continue;
    const text = (
      typeof value === 'string'
        ? value
        : Array.isArray(value)
          ? value.join('\n')
          : Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, item]) => `${key}: ${item}`)
              .join('\n')
    )
      .normalize('NFKC')
      .replace(/[\u200b-\u200d\u2060\ufeff]/gu, '')
      .trim();
    if (text) normalized[field] = text;
  }
  return normalized;
}

export function moderationDigest(fields: ModerationFields): string {
  return createHash('sha256')
    .update(textPolicyVersion)
    .update(JSON.stringify(normalizeModerationFields(fields)))
    .digest('hex');
}

export class TextModerationService implements TextModeration {
  private readonly pending = new Map<string, Promise<TextVerdict>>();

  constructor(
    private readonly store: TextModerationStore,
    private readonly gate: AssistantGenerationGate,
    private readonly classify: TextClassifier
  ) {}

  async assertAllowed(actorId: string, fields: ModerationFields): Promise<void> {
    const normalized = normalizeModerationFields(fields);
    if (!Object.keys(normalized).length) return;
    if (Object.values(normalized).reduce((sum, text) => sum + text.length, 0) > 8000) {
      throw new AppError(
        'Text content exceeds the 8000-character checking limit. Shorten the content and try again.',
        413
      );
    }
    const directThreats = findDirectThreats(normalized);
    if (directThreats.length) throw new TextModerationError(directThreats);
    const digest = moderationDigest(normalized);
    let verdict = await this.store.find(digest);
    if (verdict === null) {
      let pending = this.pending.get(digest);
      if (!pending) {
        pending = this.classifyUncached(actorId, digest, normalized);
        this.pending.set(digest, pending);
      }
      try {
        verdict = await pending;
      } finally {
        if (this.pending.get(digest) === pending) this.pending.delete(digest);
      }
    }
    if (verdict.length) throw new TextModerationError(verdict);
  }

  private async classifyUncached(actorId: string, digest: string, fields: Record<string, string>) {
    const release = await this.gate.tryAcquire();
    if (!release) throw new AppError('Content checking is busy. Try again shortly.', 503);
    try {
      if (!(await this.store.consumeBudget(actorId)))
        throw new AppError('Content checking limit exceeded. Try again later.', 429);
      const verdict = await this.classify(fields);
      await this.store.save(digest, verdict);
      return verdict;
    } finally {
      // A lease also expires automatically. A cleanup failure must not mask the verdict/error.
      await release().catch(() => logger.warn('Content checking slot release failed'));
    }
  }
}
