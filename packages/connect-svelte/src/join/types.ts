import type { Data } from "effect";

export type JoinClosedReason = "expired" | "consumed" | "revoked";

export type JoinInvalidReason = JoinClosedReason | "unknown";

export type JoinSlackOutcome = "denied" | "failed" | "expired";

export type JoinPath = "slack" | "reintersect";

export interface JoinInviter {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl: string | null;
}

export interface JoinInviteParties {
  readonly connectionId: string;
  readonly hostOrganizationId: string | null;
  readonly hostWorkspaceName: string;
  readonly hostWorkspaceLogoUrl: string | null;
  readonly invitedBy: JoinInviter | null;
}

export interface JoinCircle {
  readonly circleName: string;
  readonly circleEmoji: string | null;
}

export interface JoinInvite extends JoinInviteParties, JoinCircle {
  readonly paths: ReadonlyArray<JoinPath>;
}

export interface JoinUnknownInvite {
  readonly reason: "unknown";
}

export interface JoinClosedInvite {
  readonly reason: JoinClosedReason;
  readonly parties: JoinInviteParties;
}

export type JoinInvalidState = JoinUnknownInvite | JoinClosedInvite;

export interface JoinInvalidCopy {
  readonly title: string;
  readonly body: string;
  readonly parties: JoinInviteParties | undefined;
}

export interface InviteSentenceText {
  readonly kind: "text";
  readonly text: string;
}

export interface InviteSentenceSlot {
  readonly kind: "inviter" | "workspace";
}

export type InviteSentencePart = InviteSentenceText | InviteSentenceSlot;

export type JoinUnavailableReason = "rateLimited" | "upstream" | "unreachable" | "timeout";

export type JoinInviteState = Data.TaggedEnum<{
  Open: { readonly invite: JoinInvite };
  Closed: JoinClosedInvite;
  Unknown: Record<never, never>;
  Unavailable: { readonly reason: JoinUnavailableReason };
}>;

export type JoinFailure =
  | { readonly _tag: "ConnectInviteInvalidError"; readonly reason: JoinInvalidReason }
  | {
      readonly _tag: "ConnectSlackChannelUnavailableError";
      readonly reason:
        | "not_found"
        | "archived"
        | "not_in_channel"
        | "private_not_joined"
        | "connected_elsewhere";
    }
  | { readonly _tag: string };

export interface JoinFailureCopyOptions {
  readonly failure: JoinFailure;
  readonly fallback: () => string;
  readonly alreadyConnected: () => string;
}

export interface JoinRequestFailureLineOptions extends Omit<JoinFailureCopyOptions, "failure"> {
  readonly error: unknown;
}

export interface JoinEndpoint {
  readonly backendUrl: string;
  readonly fetch: typeof globalThis.fetch;
}

export interface JoinInviteQueryOptions extends JoinEndpoint {
  readonly token: string;
}
