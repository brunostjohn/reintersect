import type { SetupFlow, SetupFlowKind } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { Match, Option, Record, Schema } from "effect";

export type ConnectStep = 1 | 2;

export type ConnectFailure =
  | { readonly _tag: "InvalidGrant" }
  | { readonly _tag: "GrantRejected" }
  | { readonly _tag: "SessionExpired" }
  | { readonly _tag: "ProviderUnreachable" }
  | { readonly _tag: "ConnectedPersonally"; readonly memberName: string }
  | { readonly _tag: "LimitReached"; readonly limit: number }
  | { readonly _tag: "Unknown" };

type OauthFailureTag = "InvalidGrant" | "GrantRejected" | "SessionExpired" | "ProviderUnreachable";

const FAILURE_BY_TAG: Record.ReadonlyRecord<string, OauthFailureTag> = {
  ModelOauthInvalidGrant: "InvalidGrant",
  ModelOauthGrantRejected: "GrantRejected",
  ModelOauthSessionExpired: "SessionExpired",
  ModelOauthProviderUnreachable: "ProviderUnreachable",
};

const UNKNOWN_FAILURE: ConnectFailure = { _tag: "Unknown" };

const isConnectedPersonally = Schema.is(
  Schema.Struct({
    _tag: Schema.Literal("ModelAccountConnectedPersonallyError"),
    memberName: Schema.String,
  }),
);

const isLimitReached = Schema.is(
  Schema.Struct({ _tag: Schema.Literal("WorkspaceModelAccountLimitError"), limit: Schema.Number }),
);

const isTagged = Schema.is(Schema.Struct({ _tag: Schema.String }));

export const toConnectFailure = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      isConnectedPersonally,
      ({ memberName }): ConnectFailure => ({ _tag: "ConnectedPersonally", memberName }),
    ),
    Match.when(isLimitReached, ({ limit }): ConnectFailure => ({ _tag: "LimitReached", limit })),
    Match.when(isTagged, ({ _tag }) =>
      Record.get(FAILURE_BY_TAG, _tag).pipe(
        Option.match({
          onNone: () => UNKNOWN_FAILURE,
          onSome: (tag): ConnectFailure => ({ _tag: tag }),
        }),
      ),
    ),
    Match.orElse(() => UNKNOWN_FAILURE),
  );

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
    Match.tag("ConnectedPersonally", ({ memberName }) =>
      m.settings_agents_pool_connected_personally({ name: memberName }),
    ),
    Match.tag("LimitReached", ({ limit }) =>
      m.settings_agents_pool_limit_reached({ count: limit }),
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
