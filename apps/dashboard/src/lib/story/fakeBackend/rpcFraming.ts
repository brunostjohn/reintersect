// i18n-ignore-file: storybook playground

import { Rpc, type RpcGroup } from "@effect/rpc";
import { Array, Cause, Effect, type Exit, Option, Schema } from "effect";

export type RpcHandlers<R extends Rpc.Any> = {
  readonly [Current in R as Current["_tag"]]?: (
    payload: Rpc.Payload<Current>,
  ) => Effect.Effect<Rpc.Success<Current>, Rpc.Error<Current>>;
};

type AnyHandler = (payload: unknown) => Effect.Effect<unknown, unknown>;

type EncodedExit = Schema.ExitEncoded<unknown, unknown, unknown>;

type ExitCodec = Schema.Schema<Exit.Exit<unknown, unknown>, EncodedExit>;

type PayloadCodec = Schema.Schema<unknown, unknown>;

export interface RpcRoute {
  readonly requests: ReadonlyMap<string, Rpc.Any>;
  readonly handlers: Readonly<Record<string, AnyHandler | undefined>>;
}

export const rpcRoute =
  <Rpcs extends Rpc.Any>(group: RpcGroup.RpcGroup<Rpcs>) =>
  (handlers: RpcHandlers<Rpcs>): RpcRoute => ({
    requests: group.requests as unknown as ReadonlyMap<string, Rpc.Any>,
    handlers: handlers as Readonly<Record<string, AnyHandler | undefined>>,
  });

const RequestMessage = Schema.Struct({
  _tag: Schema.Literal("Request"),
  id: Schema.String,
  tag: Schema.String,
  payload: Schema.Unknown,
});

type RequestMessage = typeof RequestMessage.Type;

const isRequest = Schema.is(RequestMessage);

const parseLines = (body: string) =>
  Array.filterMap(body.split("\n"), (line) =>
    line.trim().length === 0
      ? Option.none()
      : Option.liftPredicate(JSON.parse(line) as unknown, isRequest),
  );

const dieExit = (defect: string): EncodedExit => ({
  _tag: "Failure",
  cause: { _tag: "Die", defect },
});

const encodeExit = (rpc: Rpc.Any, handler: AnyHandler, request: RequestMessage) => {
  const payloadCodec = (rpc as unknown as Rpc.AnyWithProps)
    .payloadSchema as unknown as PayloadCodec;
  const exitCodec = Rpc.exitSchema(rpc) as unknown as ExitCodec;

  return Schema.decodeUnknown(payloadCodec)(request.payload).pipe(
    Effect.orDie,
    Effect.flatMap(handler),
    Effect.exit,
    Effect.flatMap((exit) => Schema.encode(exitCodec)(exit)),
    Effect.catchAllCause((cause) => Effect.succeed(dieExit(Cause.pretty(cause)))),
  );
};

const encodeLine = (route: RpcRoute, request: RequestMessage) => {
  const rpc = route.requests.get(request.tag);
  const handler = route.handlers[request.tag];
  const exit =
    rpc === undefined || handler === undefined
      ? Effect.succeed(dieExit(`The story backend has no handler for ${request.tag}.`))
      : encodeExit(rpc, handler, request);

  return exit.pipe(
    Effect.map(
      (encoded) => `${JSON.stringify({ _tag: "Exit", requestId: request.id, exit: encoded })}\n`,
    ),
  );
};

export const respondToRpc = (route: RpcRoute, body: string): Effect.Effect<string> =>
  Effect.forEach(parseLines(body), (request) => encodeLine(route, request)).pipe(
    Effect.map((lines) => lines.join("")),
  );
