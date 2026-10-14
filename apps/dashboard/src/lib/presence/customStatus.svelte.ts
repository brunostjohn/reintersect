import type { MemberStatusSource, PresenceOverrideSource } from "./types";
import {
  activeCustomStatus,
  activePresenceOverride,
  displayedStatus,
} from "@reintersect/effect/schema";
import { Array, Order } from "effect";

const MAX_TIMER_MILLIS = 2_147_483_647;

type Deadline = number | null | undefined;

export class ExpiryClock {
  #checkedAt = $state(Date.now());

  constructor(deadlines: () => ReadonlyArray<Deadline>) {
    $effect(() => {
      const current = this.now;
      const upcoming = Array.filter(
        deadlines(),
        (deadline): deadline is number => deadline != null && deadline > current,
      );

      if (!Array.isNonEmptyReadonlyArray(upcoming)) return;

      const next = Array.min(upcoming, Order.number);
      const timer = setTimeout(
        () => {
          this.#checkedAt = Date.now();
        },
        Math.min(next - current, MAX_TIMER_MILLIS),
      );

      return () => clearTimeout(timer);
    });
  }

  get now() {
    return Math.max(this.#checkedAt, Date.now());
  }
}

export const useMemberStatus = (source: () => MemberStatusSource | null | undefined) => {
  const clock = new ExpiryClock(() => [source()?.customStatusUntil]);

  const custom = $derived.by(() => {
    const row = source();

    if (!row) return null;

    return activeCustomStatus({
      emoji: row.customStatusEmoji,
      text: row.customStatusText,
      until: row.customStatusUntil,
      now: clock.now,
    });
  });
  const displayed = $derived(
    displayedStatus({ customStatus: custom, inCallSince: source()?.inCallSince ?? null }),
  );
  const inCall = $derived(displayed?.kind === "inMeeting");

  return {
    get custom() {
      return custom;
    },
    get displayed() {
      return displayed;
    },
    get inCall() {
      return inCall;
    },
  };
};

export const useActivePresenceOverride = (
  source: () => PresenceOverrideSource | null | undefined,
) => {
  const clock = new ExpiryClock(() => [source()?.presenceOverrideUntil]);

  const current = $derived.by(() => {
    const row = source();

    if (!row) return null;

    const override = activePresenceOverride({
      override: row.presenceOverride,
      until: row.presenceOverrideUntil,
      now: clock.now,
    });

    return override === null ? null : { override, until: row.presenceOverrideUntil };
  });

  return {
    get current() {
      return current;
    },
  };
};
