import { AppError } from '../../../common/index.js';
import type { TextVerdict } from './ports/text-moderation.js';

export class TextModerationError extends AppError {
  readonly code = 'CONTENT_REJECTED';
  constructor(public readonly violations: TextVerdict) {
    super('Content violates the community rules. Edit the indicated fields and try again.', 422);
  }
}
