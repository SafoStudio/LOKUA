import { AppError, logger } from '../../../../common/index.js';
import { policy } from '../../text-policy.js';
import type { TextVerdict } from '../ports/text-moderation.js';

export class ModerationUnavailable extends AppError {
  constructor(readonly retryAfter: number) {
    super('Content checking is temporarily unavailable. Try again shortly.', 503);
  }
}

// Each process permits a single recovery probe after the cooldown.
export class ModerationCircuit {
  private failures = 0;
  private retryAt = 0;
  private probing = false;
  private generation = 0;

  async run(classify: () => Promise<TextVerdict>): Promise<TextVerdict> {
    const started = Date.now();
    if (this.probing || this.retryAt > started) {
      throw new ModerationUnavailable(Math.max(1, Math.ceil((this.retryAt - started) / 1000)));
    }
    const generation = this.generation;
    const probe = this.retryAt !== 0;
    if (probe) this.probing = true;
    try {
      const result = await classify();
      if (this.generation === generation) {
        this.failures = 0;
        this.retryAt = 0;
      }
      logger.info(
        { durationMs: Date.now() - started, rejected: result.length > 0 },
        'Moderation inference completed'
      );
      return result;
    } catch {
      if (this.generation === generation && ++this.failures >= policy.failureThreshold) {
        this.retryAt = Date.now() + policy.cooldownMs;
        this.generation++;
      }
      logger.warn(
        { durationMs: Date.now() - started, circuitOpen: this.retryAt > 0 },
        'Moderation inference failed'
      );
      throw new ModerationUnavailable(this.retryAt ? Math.ceil(policy.cooldownMs / 1000) : 1);
    } finally {
      if (probe) this.probing = false;
    }
  }
}
