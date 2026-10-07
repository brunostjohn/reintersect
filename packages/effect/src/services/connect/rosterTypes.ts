import type { Array } from "effect";

export interface RosterMember {
  readonly externalUserId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly isBot: boolean;
}

export type RosterProfile = Pick<RosterMember, "externalUserId" | "displayName" | "avatarUrl">;

export interface RosterMemberKey {
  readonly peerId: string;
  readonly externalUserId: string;
}

export interface ApplyRosterSnapshotOptions {
  readonly peerId: string;
  readonly members: Array.NonEmptyReadonlyArray<RosterMember>;
  readonly syncedAt: Date;
}

export interface RosterSnapshotResult {
  readonly present: number;
  readonly joined: number;
  readonly left: number;
}

export interface ApplyRosterJoinOptions {
  readonly peerId: string;
  readonly member: RosterMember;
  readonly at: Date;
}

export interface ApplyRosterLeaveOptions extends RosterMemberKey {
  readonly at: Date;
}

export interface ApplyRosterProfileOptions {
  readonly peerId: string;
  readonly member: RosterProfile;
}

export interface FreezeRosterOptions {
  readonly peerId: string;
  readonly at: Date;
}
