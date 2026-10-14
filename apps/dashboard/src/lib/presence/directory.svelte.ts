import type { DisplayedStatus, MemberPresence } from "@reintersect/effect/schema";
import type { OnlinePresence } from "$lib/realtimeActivity/onlinePresence.svelte";
import type { ActivePresenceOverride, MemberStatusSource, PresenceOverrideSource } from "./types";
import {
  activeCustomStatus,
  activePresenceOverride,
  displayedStatus,
  dndSilencesAlert,
  resolveMemberPresence,
} from "@reintersect/effect/schema";
import { ExpiryClock } from "./customStatus.svelte";

export interface MemberPresenceRow extends PresenceOverrideSource, Partial<MemberStatusSource> {
  readonly id: string;
  readonly dndCallsRing: boolean;
}

export interface MemberPresenceSnapshot {
  readonly rows: ReadonlyArray<MemberPresenceRow>;
  readonly selfMemberId: string;
}

export type MemberPresenceSource = () => MemberPresenceSnapshot;

export type RealtimePresence = Pick<OnlinePresence, "idle" | "isIdle" | "isOnline" | "online">;

export class PresenceDirectory {
  #source = $state.raw<MemberPresenceSource | null>(null);
  #snapshot = $derived(this.#source?.());
  #rows = $derived(new Map(this.#snapshot?.rows.map((row) => [row.id, row])));
  #selfMemberId = $derived(this.#snapshot?.selfMemberId ?? null);

  #clock: ExpiryClock;
  #realtime: RealtimePresence;

  constructor(realtime: RealtimePresence) {
    this.#realtime = realtime;
    this.#clock = new ExpiryClock(() =>
      Array.from(this.#rows.values()).flatMap(({ presenceOverrideUntil, customStatusUntil }) => [
        presenceOverrideUntil,
        customStatusUntil,
      ]),
    );
  }

  connect(source: MemberPresenceSource) {
    this.#source = source;

    return () => {
      if (this.#source === source) this.#source = null;
    };
  }

  isOnline(memberId: string) {
    return this.presenceOf(memberId) !== "offline";
  }

  presenceOf(memberId: string): MemberPresence {
    const row = this.#rows.get(memberId);
    const self = memberId === this.#selfMemberId;

    return resolveMemberPresence({
      connected: self ? this.#realtime.online : this.#realtime.isOnline(memberId),
      autoIdle: self ? this.#realtime.idle : this.#realtime.isIdle(memberId),
      override: row?.presenceOverride ?? null,
      until: row?.presenceOverrideUntil ?? null,
      now: this.#clock.now,
    });
  }

  overrideOf(memberId: string): ActivePresenceOverride | null {
    const row = this.#rows.get(memberId);

    if (!row) return null;

    const override = activePresenceOverride({
      override: row.presenceOverride,
      until: row.presenceOverrideUntil,
      now: this.#clock.now,
    });

    return override === null ? null : { override, until: row.presenceOverrideUntil };
  }

  statusOf(memberId: string): DisplayedStatus | null {
    const row = this.#rows.get(memberId);

    if (!row) return null;

    return displayedStatus({
      customStatus: activeCustomStatus({
        emoji: row.customStatusEmoji ?? null,
        text: row.customStatusText ?? null,
        until: row.customStatusUntil ?? null,
        now: this.#clock.now,
      }),
      inCallSince: row.inCallSince ?? null,
    });
  }

  get myPresence() {
    return this.#selfMemberId === null ? "offline" : this.presenceOf(this.#selfMemberId);
  }

  get myOverride(): ActivePresenceOverride | null {
    const row = this.#mine;

    if (!row) return null;

    const override = activePresenceOverride({
      override: row.presenceOverride,
      until: row.presenceOverrideUntil,
      now: this.#clock.now,
    });

    return override === null ? null : { override, until: row.presenceOverrideUntil };
  }

  get myDndCallsRing() {
    return this.#mine?.dndCallsRing ?? true;
  }

  silencesAlert(callRing: boolean) {
    const row = this.#mine;

    return dndSilencesAlert({
      override: row?.presenceOverride ?? null,
      until: row?.presenceOverrideUntil ?? null,
      now: Date.now(),
      dndCallsRing: row?.dndCallsRing ?? true,
      callRing,
    });
  }

  get #mine() {
    return this.#selfMemberId === null ? undefined : this.#rows.get(this.#selfMemberId);
  }
}
