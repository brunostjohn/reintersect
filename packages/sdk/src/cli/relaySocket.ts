import { Socket } from "@effect/platform";
import { APP_DEV_RELAY_PATH } from "@reintersect/api/apps";
import { Context, Effect, Layer, Option, Predicate, Redacted } from "effect";
import { RELAY_OPEN_TIMEOUT } from "./constants";
import { CliRuntimeUnsupportedError } from "./errors";

export interface RelayConnection {
  readonly baseUrl: string;
  readonly apiKey: Redacted.Redacted<string>;
}

export interface RelaySocketsShape {
  readonly ensureSupported: Effect.Effect<void, CliRuntimeUnsupportedError>;
  readonly open: (connection: RelayConnection) => Effect.Effect<Socket.Socket>;
}

export class RelaySockets extends Context.Tag("@reintersect/sdk/cli/RelaySockets")<
  RelaySockets,
  RelaySocketsShape
>() {}

type HeaderWebSocket = new (
  url: string,
  init: { readonly headers: Readonly<Record<string, string>> },
) => globalThis.WebSocket;

export const relayUrl = (baseUrl: string) =>
  `${baseUrl.replace(/^http/u, "ws").replace(/\/+$/u, "")}${APP_DEV_RELAY_PATH}`;

const headerWebSocket = Option.liftPredicate(
  Reflect.get(globalThis, "WebSocket"),
  Predicate.isFunction,
).pipe(Option.map((constructor) => constructor as HeaderWebSocket));

const unsupported = () => new CliRuntimeUnsupportedError({ feature: "WebSocket" });

export const RelaySocketsLive = Layer.succeed(RelaySockets, {
  ensureSupported: Option.match(headerWebSocket, {
    onNone: () => Effect.fail(unsupported()),
    onSome: () => Effect.void,
  }),
  open: ({ baseUrl, apiKey }) =>
    Option.match(headerWebSocket, {
      onNone: () => Effect.die(unsupported()),
      onSome: (WebSocketWithHeaders) =>
        Socket.makeWebSocket(relayUrl(baseUrl), {
          closeCodeIsError: () => true,
          openTimeout: RELAY_OPEN_TIMEOUT,
        }).pipe(
          Effect.provideService(
            Socket.WebSocketConstructor,
            (url) =>
              new WebSocketWithHeaders(url, {
                headers: { authorization: `Bearer ${Redacted.value(apiKey)}` },
              }),
          ),
        ),
    }),
});
