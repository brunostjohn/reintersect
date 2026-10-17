import type {
  DisplayedStatus,
  MemberPresence,
  MemberPresenceOverride,
} from "@reintersect/effect/schema";

export type PresenceChoice = "online" | MemberPresenceOverride;

export interface StatusView {
  readonly emoji: string;
  readonly text: string | null;
  readonly until: number | null;
}

export interface ActivePresenceOverride {
  readonly override: MemberPresenceOverride;
  readonly until: number | null;
}

export interface MemberPresenceRow {
  readonly id: string;
  readonly presenceOverride: MemberPresenceOverride | null;
  readonly presenceOverrideUntil: number | null;
  readonly customStatusEmoji: string | null;
  readonly customStatusText: string | null;
  readonly customStatusUntil: number | null;
  readonly inCallSince: number | null;
  readonly dndCallsRing: boolean;
}

export interface MemberPresenceSnapshot {
  readonly rows: ReadonlyArray<MemberPresenceRow>;
  readonly selfMemberId: string | null;
}

export interface RealtimePresence {
  readonly online: boolean;
  readonly idle: boolean;
  isOnline(memberId: string): boolean;
  isIdle(memberId: string): boolean;
  subscribe(listener: () => void): () => void;
}

export interface MemberPresenceState {
  readonly presence: MemberPresence;
  readonly status: StatusView | null;
  readonly inMeeting: boolean;
  readonly override: ActivePresenceOverride | null;
}

export interface MyPresenceState extends MemberPresenceState {
  readonly dndCallsRing: boolean;
}

export interface PresenceReader {
  isOnline(memberId: string): boolean;
  presenceOf(memberId: string): MemberPresence;
  statusOf(memberId: string): DisplayedStatus | null;
  overrideOf(memberId: string): ActivePresenceOverride | null;
  silencesAlert(callRing: boolean): boolean;
  readonly myPresence: MemberPresence;
  readonly myOverride: ActivePresenceOverride | null;
  readonly myDndCallsRing: boolean;
}
