import type { ConnectChatProvider, ConnectViewGateOutcome } from "@reintersect/effect/schema";

export interface ViewerIdentity {
  readonly externalUserId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

export interface ViewerChatPeer {
  readonly id: string;
  readonly provider: ConnectChatProvider;
  readonly rosterSyncedAt: Date | null;
}

export type ViewerSignInOutcome =
  | { readonly result: "granted"; readonly handoff: string }
  | { readonly result: "not_member"; readonly handoff: string }
  | { readonly result: Exclude<ConnectViewGateOutcome, "not_member"> };
