import type { AgreedNudge } from "@/components/chat/model/cardTypes";
import { isActiveDecisionRunStatus } from "@reintersect/decisions/utils";
import { Array, Duration, Option, Order, pipe } from "effect";

export const AGREEMENT_HOLD_MS = Duration.toMillis(Duration.minutes(10));

export interface NudgeStack {
  readonly current: AgreedNudge | null;
  readonly others: ReadonlyArray<AgreedNudge>;
}

export interface DecisionRunSource {
  readonly id: string;
  readonly post?:
    | { readonly latestDecisionRun?: { readonly status: string } | null | undefined }
    | undefined;
}

interface NudgeStackOptions {
  readonly nudges: ReadonlyArray<AgreedNudge>;
  readonly selected: string | null;
}

interface AgreementHeldOptions {
  readonly agreedAt: number;
  readonly now: number;
}

interface HeldNudgesOptions {
  readonly nudges: ReadonlyArray<AgreedNudge>;
  readonly now: number;
}

export const agreementHeld = ({ agreedAt, now }: AgreementHeldOptions) =>
  now - agreedAt >= AGREEMENT_HOLD_MS;

export const heldNudges = ({ nudges, now }: HeldNudgesOptions) =>
  Array.filter(nudges, ({ agreedAt }) => agreementHeld({ agreedAt, now }));

export const nextHeldAt = ({ nudges, now }: HeldNudgesOptions) =>
  pipe(
    nudges,
    Array.map(({ agreedAt }) => agreedAt + AGREEMENT_HOLD_MS),
    Array.filter((heldAt) => heldAt > now),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.min(Order.number) }),
  );

export const nudgeStack = ({ nudges, selected }: NudgeStackOptions): NudgeStack => {
  const current = pipe(
    Array.findFirst(nudges, (nudge) => nudge.postId === selected),
    Option.orElse(() => Array.head(nudges)),
    Option.getOrNull,
  );

  return {
    current,
    others:
      current === null ? [] : Array.filter(nudges, (nudge) => nudge.postId !== current.postId),
  };
};

export const writingDecisions = (rows: ReadonlyArray<DecisionRunSource>) =>
  new Set(
    Array.filterMap(rows, (row) =>
      isActiveDecisionRunStatus(row.post?.latestDecisionRun?.status)
        ? Option.some(row.id)
        : Option.none(),
    ),
  );
