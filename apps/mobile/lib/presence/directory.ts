import type { DisplayedStatus, MemberPresence } from "@reintersect/effect/schema";
import type {
  ActivePresenceOverride,
  MemberPresenceRow,
  MemberPresenceSnapshot,
  MemberPresenceState,
  MyPresenceState,
  PresenceReader,
  RealtimePresence,
  StatusView,
} from "./types";
import {
  activeCustomStatus,
  activePresenceOverride,
  displayedStatus,
  dndSilencesAlert,
  resolveMemberPresence,
} from "@reintersect/effect/schema";
import { Array, Order } from "effect";
import { toStatusView } from "./memberStatus";

const MAX_TIMER_MILLIS = 2_147_483_647;

export const OFFLINE_PRESENCE: MemberPresenceState = {
  presence: "offline",
  status: null,
  inMeeting: false,
  override: null,
};

export const MY_OFFLINE_PRESENCE: MyPresenceState = { ...OFFLINE_PRESENCE, dndCallsRing: true };

const sameOverride = (a: ActivePresenceOverride | null, b: ActivePresenceOverride | null) =>
  a === b || (a !== null && b !== null && a.override === b.override && a.until === b.until);

const sameStatus = (a: StatusView | null, b: StatusView | null) =>
  a === b ||
  (a !== null && b !== null && a.emoji === b.emoji && a.text === b.text && a.until === b.until);

const sameState = (a: MemberPresenceState, b: MemberPresenceState) =>
  a.presence === b.presence &&
  a.inMeeting === b.inMeeting &&
  sameStatus(a.status, b.status) &&
  sameOverride(a.override, b.override);

export class PresenceDirectory implements PresenceReader {
  #checkedAt = Date.now();
  #expiryTimer: ReturnType<typeof setTimeout> | null = null;
  #listeners = new Set<() => void>();
  #myState = MY_OFFLINE_PRESENCE;
  #readerSnapshot: { readonly version: number; readonly reader: PresenceReader } | null = null;
  #realtime: RealtimePresence | null = null;
  #rows = new Map<string, MemberPresenceRow>();
  #selfMemberId: string | null = null;
  #stateCache = new Map<string, MemberPresenceState>();
  #unsubscribeRealtime: (() => void) | null = null;
  #version = 0;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  get reader() {
    if (this.#readerSnapshot?.version === this.#version) return this.#readerSnapshot.reader;

    const reader: PresenceReader = {
      isOnline: (memberId) => this.isOnline(memberId),
      presenceOf: (memberId) => this.presenceOf(memberId),
      statusOf: (memberId) => this.statusOf(memberId),
      overrideOf: (memberId) => this.overrideOf(memberId),
      silencesAlert: (callRing) => this.silencesAlert(callRing),
      myPresence: this.myPresence,
      myOverride: this.myOverride,
      myDndCallsRing: this.myDndCallsRing,
    };

    this.#readerSnapshot = { version: this.#version, reader };
    return reader;
  }

  attachRealtime(realtime: RealtimePresence | null) {
    if (realtime === this.#realtime) return;

    this.#unsubscribeRealtime?.();
    this.#realtime = realtime;
    this.#unsubscribeRealtime = realtime?.subscribe(this.#emit) ?? null;
    this.#emit();
  }

  setRows({ rows, selfMemberId }: MemberPresenceSnapshot) {
    this.#rows = new Map(rows.map((row) => [row.id, row]));
    this.#selfMemberId = selfMemberId;
    this.#tick();
  }

  dispose() {
    if (this.#expiryTimer) clearTimeout(this.#expiryTimer);
    this.#expiryTimer = null;
    this.attachRealtime(null);
  }

  isOnline(memberId: string) {
    return this.presenceOf(memberId) !== "offline";
  }

  presenceOf(memberId: string): MemberPresence {
    const row = this.#rows.get(memberId);

    return resolveMemberPresence({
      connected: this.#connected(memberId),
      autoIdle: this.#autoIdle(memberId),
      override: row?.presenceOverride ?? null,
      until: row?.presenceOverrideUntil ?? null,
      now: this.#checkedAt,
    });
  }

  overrideOf(memberId: string): ActivePresenceOverride | null {
    const row = this.#rows.get(memberId);

    if (!row) return null;

    const override = activePresenceOverride({
      override: row.presenceOverride,
      until: row.presenceOverrideUntil,
      now: this.#checkedAt,
    });

    return override === null ? null : { override, until: row.presenceOverrideUntil };
  }

  statusOf(memberId: string): DisplayedStatus | null {
    const row = this.#rows.get(memberId);

    if (!row) return null;

    return displayedStatus({
      customStatus: activeCustomStatus({
        emoji: row.customStatusEmoji,
        text: row.customStatusText,
        until: row.customStatusUntil,
        now: this.#checkedAt,
      }),
      inCallSince: row.inCallSince,
    });
  }

  stateOf(memberId: string): MemberPresenceState {
    const displayed = this.statusOf(memberId);
    const next: MemberPresenceState = {
      presence: this.presenceOf(memberId),
      status: displayed === null ? null : toStatusView(displayed),
      inMeeting: displayed?.kind === "inMeeting",
      override: this.overrideOf(memberId),
    };
    const previous = this.#stateCache.get(memberId);

    if (previous && sameState(previous, next)) return previous;

    this.#stateCache.set(memberId, next);
    return next;
  }

  get myPresence() {
    return this.#selfMemberId === null ? "offline" : this.presenceOf(this.#selfMemberId);
  }

  get myOverride() {
    return this.#selfMemberId === null ? null : this.overrideOf(this.#selfMemberId);
  }

  get myDndCallsRing() {
    return this.#mine?.dndCallsRing ?? true;
  }

  get myState() {
    if (this.#selfMemberId === null) return MY_OFFLINE_PRESENCE;

    const state = this.stateOf(this.#selfMemberId);
    const dndCallsRing = this.myDndCallsRing;
    const previous = this.#myState;

    if (sameState(previous, state) && previous.dndCallsRing === dndCallsRing) return previous;

    this.#myState = { ...state, dndCallsRing };
    return this.#myState;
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

  #connected(memberId: string) {
    if (!this.#realtime) return false;

    return memberId === this.#selfMemberId
      ? this.#realtime.online
      : this.#realtime.isOnline(memberId);
  }

  #autoIdle(memberId: string) {
    if (!this.#realtime) return false;

    return memberId === this.#selfMemberId ? this.#realtime.idle : this.#realtime.isIdle(memberId);
  }

  #emit = () => {
    this.#version += 1;
    for (const listener of this.#listeners) listener();
  };

  #tick = () => {
    this.#checkedAt = Date.now();
    this.#scheduleExpiry();
    this.#emit();
  };

  #scheduleExpiry() {
    if (this.#expiryTimer) clearTimeout(this.#expiryTimer);
    this.#expiryTimer = null;

    const checkedAt = this.#checkedAt;
    const deadlines = Array.flatMap(
      Array.fromIterable(this.#rows.values()),
      ({ presenceOverrideUntil, customStatusUntil }) => [presenceOverrideUntil, customStatusUntil],
    );
    const upcoming = Array.filter(
      deadlines,
      (deadline): deadline is number => deadline != null && deadline > checkedAt,
    );

    if (!Array.isNonEmptyReadonlyArray(upcoming)) return;

    const next = Array.min(upcoming, Order.number);
    this.#expiryTimer = setTimeout(this.#tick, Math.min(next - checkedAt, MAX_TIMER_MILLIS));
  }
}
