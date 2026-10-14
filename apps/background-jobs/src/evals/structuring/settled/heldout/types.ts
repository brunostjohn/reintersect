export const HELDOUT_NEGATIVE_KINDS = [
  "finishedWork",
  "statusFact",
  "opinion",
  "passingPoint",
  "answeredQuestion",
  "beforeBacking",
  "agreedThenPushback",
] as const;

export const HELDOUT_POSITIVE_KINDS = ["weakAgreement", "strongAgreement"] as const;

export type HeldoutKind =
  | (typeof HELDOUT_NEGATIVE_KINDS)[number]
  | (typeof HELDOUT_POSITIVE_KINDS)[number];

export interface HeldoutReaction {
  readonly emoji: string;
  readonly by: ReadonlyArray<string>;
}

export interface HeldoutLine {
  readonly by: string;
  readonly text: string;
  readonly replyTo?: number;
  readonly reactions?: ReadonlyArray<HeldoutReaction>;
}

export interface HeldoutCase {
  readonly id: string;
  readonly kind: HeldoutKind;
  readonly title: string;
  readonly candidate: boolean;
  readonly evidence: ReadonlyArray<number>;
  readonly lines: ReadonlyArray<HeldoutLine>;
}
