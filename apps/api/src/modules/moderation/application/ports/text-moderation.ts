export type ModerationFields = Readonly<
  Record<string, string | null | undefined | readonly string[] | Readonly<Record<string, string>>>
>;

export interface TextModeration {
  assertAllowed(actorId: string, fields: ModerationFields): Promise<void>;
}

export const textModerationRules = [
  'PROFANITY',
  'HARASSMENT',
  'THREATS',
  'HATE',
  'EXPLICIT_SEXUAL',
  'CHILD_SEXUAL_EXPLOITATION',
  'DANGEROUS_INSTRUCTIONS',
  'DANGER_TO_MINORS'
] as const;
export type TextModerationRule = (typeof textModerationRules)[number];
export interface TextViolation {
  field: string;
  rule: TextModerationRule;
}
export type TextVerdict = readonly TextViolation[];

export interface TextModerationStore {
  find(digest: string): Promise<TextVerdict | null>;
  save(digest: string, verdict: TextVerdict): Promise<void>;
  reserveBudget(actorId: string): Promise<(() => Promise<void>) | null>;
}
