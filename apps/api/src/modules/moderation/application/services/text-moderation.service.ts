import { createHash } from 'node:crypto';
import { AppError, logger } from '../../../../common/index.js';
import type { GenerationGate } from '../../../../common/types/generation-gate.js';
import { policy } from '../../text-policy.js';
import { ModerationCircuit, ModerationUnavailable } from './moderation-circuit.js';
import type {
  ModerationFields,
  TextModeration,
  TextModerationStore,
  TextVerdict
} from '../ports/text-moderation.js';
import { TextModerationError } from '../text-moderation-error.js';
import { findDirectThreats } from '../../domain/direct-threats.js';

// Bump on any policy, prompt, normalization, or classifier change to invalidate verdicts.
export const textPolicyVersion = JSON.stringify(policy);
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
  private readonly circuit = new ModerationCircuit();
  private readonly pending = new Map<string, Promise<TextVerdict>>();

  constructor(
    private readonly store: TextModerationStore,
    private readonly gate: GenerationGate,
    private readonly classify: TextClassifier
  ) {}

  async assertAllowed(actorId: string, fields: ModerationFields): Promise<void> {
    const normalized = normalizeModerationFields(fields);
    if (!Object.keys(normalized).length) return;
    if (
      Object.values(normalized).reduce((sum, text) => sum + text.length, 0) > policy.maxCharacters
    ) {
      throw new AppError(
        `Text content exceeds the ${policy.maxCharacters}-character checking limit. Shorten the content and try again.`,
        413
      );
    }
    const directThreats = findDirectThreats(normalized);
    if (directThreats.length) throw new TextModerationError(directThreats);
    const digest = moderationDigest(fields);
    let verdict = await this.store.find(digest);
    if (verdict === null) {
      const refund = await this.store.reserveBudget(actorId);
      if (!refund) throw new AppError('Content checking limit exceeded. Try again later.', 429);
      try {
        let pending = this.pending.get(digest);
        if (!pending) {
          pending = this.classifyUncached(digest, normalized);
          this.pending.set(digest, pending);
        }
        try {
          verdict = await pending;
        } finally {
          if (this.pending.get(digest) === pending) this.pending.delete(digest);
        }
      } catch (error) {
        await refund().catch(() => logger.warn('Moderation budget refund failed'));
        throw error;
      }
    } else {
      logger.debug('Moderation cache hit');
    }
    if (verdict.length) throw new TextModerationError(verdict);
  }

  private async classifyUncached(digest: string, fields: Record<string, string>) {
    const release = await this.gate.tryAcquire();
    if (!release) {
      logger.debug('Moderation slots busy');
      throw new ModerationUnavailable(1);
    }
    try {
      const verdict = await this.circuit.run(() => this.classify(fields));
      await this.store.save(digest, verdict);
      return verdict;
    } finally {
      await release().catch(() => logger.warn('Content checking slot release failed'));
    }
  }
}

export function selectTextModeration(
  mode: 'off' | 'enforce',
  classifier?: TextModeration
): TextModeration {
  if (mode === 'off') return { async assertAllowed() {} };
  return (
    classifier ?? {
      async assertAllowed(_actorId, fields) {
        if (Object.keys(normalizeModerationFields(fields)).length)
          throw new AppError('Content checking is not configured', 503);
      }
    }
  );
}
