import type { DiscordJoinInfoSchema, DiscordJoinPreviewSchema } from "@reintersect/backend/client";
import type { Option } from "effect";

export type DiscordJoinInfo = typeof DiscordJoinInfoSchema.Type;

export type DiscordJoinPreview = typeof DiscordJoinPreviewSchema.Type;

export type DiscordJoinMatch = Extract<DiscordJoinPreview, { readonly _tag: "match" }>;

export type DiscordJoinWaiting = Pick<DiscordJoinMatch, "person" | "messageCount" | "circles">;

export type DiscordJoinCircle = DiscordJoinMatch["circles"][number];

export type DiscordJoinLoadFailure = "notFound" | "failed";

export type DiscordJoinRemote<A> =
  | { readonly status: "pending" }
  | { readonly status: "failed"; readonly failure: DiscordJoinLoadFailure }
  | { readonly status: "ready"; readonly value: A };

export type DiscordJoinSession = "pending" | "signedOut" | "signedIn";

export type DiscordJoinSignInProblem =
  | "waitlistRequired"
  | "unverifiedEmail"
  | "linkUnverified"
  | "accountNotLinked"
  | "emailMismatch"
  | "discordTaken"
  | "signInFailed"
  | "startFailed";

export type DiscordJoinRemedy = "discord" | "emailCode" | "differentAccount";

export type DiscordJoinStartFailure = "notFound" | "linkOff" | "failed";

export type DiscordJoinMatchFailure = "unpaid" | "failed";

export type DiscordJoinClaimFailure =
  | { readonly kind: "notOnList"; readonly adminName: string }
  | { readonly kind: "linkOff" | "noDiscordAccount" | "notFound" | DiscordJoinMatchFailure };

export interface DiscordJoinStartState {
  readonly pending: boolean;
  readonly failure: Option.Option<DiscordJoinStartFailure>;
}

export interface DiscordJoinClaimState {
  readonly pending: boolean;
  readonly succeeded: boolean;
  readonly failure: Option.Option<DiscordJoinClaimFailure>;
}

export interface DiscordJoinViewInput {
  readonly info: DiscordJoinRemote<DiscordJoinInfo>;
  readonly session: DiscordJoinSession;
  readonly preview: DiscordJoinRemote<DiscordJoinPreview>;
  readonly callbackProblem: Option.Option<DiscordJoinSignInProblem>;
  readonly start: DiscordJoinStartState;
  readonly claim: DiscordJoinClaimState;
  readonly entering: boolean;
}

interface DiscordJoinClaimFields {
  readonly invite: DiscordJoinInfo;
  readonly match: DiscordJoinWaiting;
  readonly claiming: boolean;
  readonly failure: Option.Option<DiscordJoinMatchFailure>;
}

export type DiscordJoinView =
  | { readonly kind: "loading" }
  | { readonly kind: "loadFailed" }
  | { readonly kind: "notFound" }
  | { readonly kind: "entering" }
  | { readonly kind: "linkOff"; readonly invite: DiscordJoinInfo }
  | {
      readonly kind: "signIn";
      readonly invite: DiscordJoinInfo;
      readonly problem: Option.Option<DiscordJoinSignInProblem>;
      readonly remedy: DiscordJoinRemedy;
      readonly starting: boolean;
      readonly signedIn: boolean;
    }
  | { readonly kind: "notOnList"; readonly invite: DiscordJoinInfo; readonly adminName: string }
  | ({ readonly kind: "match" } & DiscordJoinClaimFields)
  | ({ readonly kind: "memberMatch"; readonly organizationId: string } & DiscordJoinClaimFields)
  | {
      readonly kind: "memberNothingWaiting";
      readonly invite: DiscordJoinInfo;
      readonly match: DiscordJoinWaiting;
      readonly organizationId: string;
      readonly opening: boolean;
    }
  | {
      readonly kind: "memberNoDiscord";
      readonly invite: DiscordJoinInfo;
      readonly organizationId: string;
      readonly problem: Option.Option<DiscordJoinSignInProblem>;
      readonly remedy: DiscordJoinRemedy;
      readonly linking: boolean;
    };

export type DiscordJoinFailure =
  | { readonly _tag: "DiscordJoinNotOnListError"; readonly adminName: string }
  | { readonly _tag: string };

export type DiscordJoinQueryError =
  | { readonly _tag: "EffectQueryFailure"; readonly failure: DiscordJoinFailure }
  | { readonly _tag: "EffectQueryDefect" };
