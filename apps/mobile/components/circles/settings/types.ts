import type { QueryResultDetails } from "@reintersect/database/zero";
import type { ChatRosterPeer } from "@/components/connect/chatRoster";

export type CardEdge = "only" | "first" | "middle" | "last";

export type MembersListStatus = "loading" | "ready" | "failed";

export type ChatRosterStatus = QueryResultDetails["type"];

export interface MemberListUser {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly email?: string | null;
}

export interface MemberListRow {
  readonly id: string;
  readonly memberId: string;
  readonly role: "owner" | "admin" | "member";
  readonly member?: { readonly user?: MemberListUser | null } | null;
}

export interface ChatRosterRowInput {
  readonly id: string;
  readonly actorId?: string | null;
  readonly displayName: string;
  readonly avatarUrl?: string | null;
}

export interface ChatRosterResult<S extends ChatRosterRowInput> {
  readonly rows: ReadonlyArray<S>;
  readonly status: ChatRosterStatus;
}

export type ChatRosterNote =
  | { readonly kind: "syncing" }
  | { readonly kind: "frozen"; readonly frozenAt: number }
  | { readonly kind: "failed" }
  | { readonly kind: "empty" }
  | { readonly kind: "noMatches"; readonly term: string };

export type CircleMembersItem<R extends MemberListRow, S extends ChatRosterRowInput> =
  | { readonly kind: "addMember"; readonly key: string; readonly edge: CardEdge }
  | {
      readonly kind: "self";
      readonly key: string;
      readonly row: MemberListRow;
      readonly edge: CardEdge;
    }
  | {
      readonly kind: "member";
      readonly key: string;
      readonly row: R;
      readonly isMe: boolean;
      readonly edge: CardEdge;
    }
  | {
      readonly kind: "memberSkeleton";
      readonly key: string;
      readonly index: number;
      readonly edge: CardEdge;
    }
  | { readonly kind: "membersError"; readonly key: string; readonly edge: CardEdge }
  | { readonly kind: "membersNoMatches"; readonly key: string; readonly term: string }
  | { readonly kind: "rosterHeader"; readonly key: string; readonly peer: ChatRosterPeer }
  | {
      readonly kind: "rosterNote";
      readonly key: string;
      readonly peer: ChatRosterPeer;
      readonly note: ChatRosterNote;
    }
  | {
      readonly kind: "rosterMember";
      readonly key: string;
      readonly member: S;
      readonly edge: CardEdge;
    };

export interface ChatRosterSlice<S extends ChatRosterRowInput> {
  readonly peer: ChatRosterPeer;
  readonly result: ChatRosterResult<S>;
}
