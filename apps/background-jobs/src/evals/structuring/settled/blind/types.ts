import type { HeldoutCase, HeldoutKind } from "#evals/structuring/settled/heldout/types";
import { HELDOUT_POSITIVE_KINDS } from "#evals/structuring/settled/heldout/types";

export const BLIND_EXTRA_NEGATIVE_KINDS = [
  "partialOpenQuestion",
  "sarcasm",
  "earlierProposal",
] as const;

export const BLIND_EXTRA_POSITIVE_KINDS = ["buriedAgreement", "counterAgreed"] as const;

export type BlindKind =
  | HeldoutKind
  | (typeof BLIND_EXTRA_NEGATIVE_KINDS)[number]
  | (typeof BLIND_EXTRA_POSITIVE_KINDS)[number];

export const BLIND_POSITIVE_KINDS: ReadonlyArray<BlindKind> = [
  ...HELDOUT_POSITIVE_KINDS,
  ...BLIND_EXTRA_POSITIVE_KINDS,
];

export interface BlindCase extends Omit<HeldoutCase, "kind" | "candidate"> {
  readonly kind: BlindKind;
  readonly hard?: boolean;
}
