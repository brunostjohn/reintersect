import type { SetupFlow, SetupFlowKind } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export type ConnectStep = 1 | 2;

export type ConnectFailure =
  | { readonly _tag: "InvalidGrant" }
  | { readonly _tag: "GrantRejected" }
  | { readonly _tag: "SessionExpired" }
  | { readonly _tag: "ProviderUnreachable" }
  | { readonly _tag: "Unknown" };

const FAILURE_BY_TAG: Record<string, ConnectFailure["_tag"]> = {
  ModelOauthInvalidGrant: "InvalidGrant",
  ModelOauthGrantRejected: "GrantRejected",
  ModelOauthSessionExpired: "SessionExpired",
  ModelOauthProviderUnreachable: "ProviderUnreachable",
};

export const toConnectFailure = (error: unknown): ConnectFailure => {
  const tag =
    typeof error === "object" && error !== null && "_tag" in error && typeof error._tag === "string"
      ? FAILURE_BY_TAG[error._tag]
      : undefined;

  return tag ? { _tag: tag } : { _tag: "Unknown" };
};

export const isRecoverableInPlace = (failure: ConnectFailure) =>
  failure._tag === "InvalidGrant" ||
  failure._tag === "ProviderUnreachable" ||
  failure._tag === "Unknown";

export const failureMessage = (failure: ConnectFailure) =>
  Match.value(failure).pipe(
    Match.tag("InvalidGrant", () => m.settings_agents_connect_failure_invalid_grant()),
    Match.tag("GrantRejected", () => m.settings_agents_connect_failure_grant_rejected()),
    Match.tag("SessionExpired", () => m.settings_agents_connect_failure_session_expired()),
    Match.tag("ProviderUnreachable", () =>
      m.settings_agents_connect_failure_provider_unreachable(),
    ),
    Match.tag("Unknown", () => m.settings_agents_connect_failure_unknown()),
    Match.exhaustive,
  );

export class ConnectFlowState {
  step = $state<ConnectStep>(1);
  flow = $state<SetupFlow | null>(null);
  failure = $state<ConnectFailure | null>(null);
  preferredFlow = $state<SetupFlowKind | undefined>(undefined);

  readonly kind = $derived(this.flow?._tag);

  readonly isBlocked = $derived(this.failure !== null && !isRecoverableInPlace(this.failure));

  begun(flow: SetupFlow) {
    this.flow = flow;
    this.failure = null;
    this.step = 1;
  }

  advance() {
    this.step = 2;
    this.failure = null;
  }

  back() {
    this.step = 1;
    this.failure = null;
  }

  fail(error: unknown) {
    this.failure = toConnectFailure(error);
  }

  fallBackToPaste() {
    this.preferredFlow = "Paste";
    this.flow = null;
    this.failure = null;
    this.step = 1;
  }

  restart() {
    this.flow = null;
    this.failure = null;
    this.step = 1;
  }
}
