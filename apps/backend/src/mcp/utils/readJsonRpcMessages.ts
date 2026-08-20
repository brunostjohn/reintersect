import type { JsonRpcMessage } from "#mcp/types";
import { HttpServerRequest } from "@effect/platform";
import { Array, Effect, Schema } from "effect";
import { JsonRpcMessageSchema } from "#mcp/schema/index";

export const readJsonRpcMessages = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;

  if (request.method !== "POST") {
    return [] as ReadonlyArray<JsonRpcMessage>;
  }

  const body = yield* request.json;

  const decoded = yield* Effect.all(
    Array.map(Array.ensure(body), (message) =>
      Effect.option(Schema.decodeUnknown(JsonRpcMessageSchema)(message)),
    ),
  );

  return Array.getSomes(decoded);
}).pipe(
  Effect.orElseSucceed(() => [] as ReadonlyArray<JsonRpcMessage>),
  Effect.withSpan("mcp.readJsonRpcMessages"),
);
