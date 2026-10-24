import { m } from "@reintersect/copy/messages";
import { Match, Option, Record, Schema } from "effect";

export interface ConnectFailure {
  readonly message: string;
  readonly terminal: boolean;
}

const OAUTH_FAILURES: Record.ReadonlyRecord<string, () => ConnectFailure> = {
  ModelOauthInvalidGrant: () => ({
    message: m.settings_agents_connect_failure_invalid_grant(),
    terminal: false,
  }),
  ModelOauthGrantRejected: () => ({
    message: m.settings_agents_connect_failure_grant_rejected(),
    terminal: true,
  }),
  ModelOauthSessionExpired: () => ({
    message: m.settings_agents_connect_failure_session_expired(),
    terminal: true,
  }),
  ModelOauthProviderUnreachable: () => ({
    message: m.settings_agents_connect_failure_provider_unreachable(),
    terminal: false,
  }),
};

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

export const toConnectFailure = (error: unknown, fallback: string) =>
  Match.value(error).pipe(
    Match.when(
      isConnectedPersonally,
      ({ memberName }): ConnectFailure => ({
        message: m.settings_agents_pool_connected_personally({ name: memberName }),
        terminal: true,
      }),
    ),
    Match.when(
      isLimitReached,
      ({ limit }): ConnectFailure => ({
        message: m.settings_agents_pool_limit_reached({ count: limit }),
        terminal: true,
      }),
    ),
    Match.when(isTagged, ({ _tag }) =>
      Record.get(OAUTH_FAILURES, _tag).pipe(
        Option.match({
          onNone: (): ConnectFailure => ({ message: fallback, terminal: false }),
          onSome: (failure) => failure(),
        }),
      ),
    ),
    Match.orElse((): ConnectFailure => ({ message: fallback, terminal: false })),
  );
