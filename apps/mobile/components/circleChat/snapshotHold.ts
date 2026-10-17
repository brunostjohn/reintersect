import { useState } from "react";
import { OPEN_TIMEOUT_MS } from "@/hooks/chat/chatPages";

export interface HeldSnapshot<T> {
  readonly scope: string;
  readonly value: T;
  readonly since: number | null;
}

interface HoldDecisionOptions<T> {
  readonly scope: string;
  readonly shown: HeldSnapshot<T> | null;
  readonly next: T;
  readonly resolved: boolean;
  readonly now: number;
}

export const holdDecision = <T>({ scope, shown, next, resolved, now }: HoldDecisionOptions<T>) => {
  if (resolved) return { scope, value: next, since: null };
  if (shown === null) return null;

  const since = shown.since ?? now;

  return now - since >= OPEN_TIMEOUT_MS ? { scope, value: next, since: null } : { ...shown, since };
};

interface SnapshotHoldOptions<T> {
  readonly scope: string;
  readonly next: T;
  readonly same: (a: T, b: T) => boolean;
}

export const useSnapshotHold = <T>({ scope, next, same }: SnapshotHoldOptions<T>) => {
  const [shown, setShown] = useState<HeldSnapshot<T> | null>(null);
  const current = shown?.scope === scope ? shown : null;

  const settle = (resolved: boolean) => {
    const decided = holdDecision({ scope, shown: current, next, resolved, now: Date.now() });
    const changed =
      decided !== null &&
      (current === null || decided.since !== current.since || !same(decided.value, current.value));

    if (changed) setShown(decided);

    return decided?.value ?? null;
  };

  return { held: current?.value ?? null, settle };
};
