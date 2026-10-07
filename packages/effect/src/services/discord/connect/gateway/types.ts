import type { REST } from "@discordjs/rest";
import type { Effect, Option, Redacted, Schema, Scope } from "effect";
import type {
  DiscordGatewayConnectError,
  DiscordGatewayFatalCloseError,
  DiscordGatewayOverflowError,
  DiscordGatewaySendError,
} from "./errors";
import type { DiscordGatewaySessionSchema } from "./schema";

export type DiscordGatewaySession = Schema.Schema.Type<typeof DiscordGatewaySessionSchema>;

export interface DiscordGatewayDispatch {
  readonly t: string;
  readonly s: number;
  readonly d: unknown;
}

export interface DiscordGatewaySessionStore {
  readonly load: Effect.Effect<Option.Option<DiscordGatewaySession>>;
  readonly save: (session: Option.Option<DiscordGatewaySession>) => Effect.Effect<void>;
}

export interface DiscordGatewayConnectOptions<R> {
  readonly token: Redacted.Redacted<string>;
  readonly intents: number;
  readonly session: DiscordGatewaySessionStore;
  readonly onDispatch: (dispatch: DiscordGatewayDispatch) => Effect.Effect<void, never, R>;
}

export interface ConnectDiscordGatewayOptions<R> extends DiscordGatewayConnectOptions<R> {
  readonly rest: REST;
  readonly gatewayUrl: Option.Option<string>;
  readonly queueCapacity: number;
}

export interface DiscordGatewayHandle {
  readonly requestGuildMembers: (guildId: string) => Effect.Effect<void, DiscordGatewaySendError>;
  readonly failed: Effect.Effect<
    never,
    DiscordGatewayFatalCloseError | DiscordGatewayOverflowError
  >;
}

export type DiscordGatewayConnect = <R>(
  options: DiscordGatewayConnectOptions<R>,
) => Effect.Effect<
  DiscordGatewayHandle,
  DiscordGatewayConnectError | DiscordGatewayFatalCloseError | DiscordGatewayOverflowError,
  R | Scope.Scope
>;

export interface DiscordGatewayManagerOptions {
  readonly rest: REST;
  readonly token: string;
  readonly intents: number;
  readonly gatewayUrl: Option.Option<string>;
  readonly retrieveSession: () => DiscordGatewaySession | null | Promise<null>;
  readonly updateSession: (session: DiscordGatewaySession | null) => void;
}

export interface QueuedDiscordDispatch {
  readonly dispatch: DiscordGatewayDispatch;
  readonly session: Option.Option<DiscordGatewaySession>;
}
