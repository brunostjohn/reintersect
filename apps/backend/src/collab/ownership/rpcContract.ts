import type { ParseResult } from "effect";
import { Effect, Option, Schema } from "effect";

export const ReplicaRpcSystemErrorSchema = Schema.Literal(
  "defect",
  "unknownKind",
  "invalidRequest",
);

export type ReplicaRpcSystemError = typeof ReplicaRpcSystemErrorSchema.Type;

export const ReplicaRpcRequestHeaderSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  from: Schema.NonEmptyString,
  deadline: Schema.NonNegativeInt,
  kind: Schema.NonEmptyString,
});

export interface ReplicaRpcRequest<Request> {
  readonly id: string;
  readonly from: string;
  readonly deadline: number;
  readonly kind: string;
  readonly payload: Request;
}

export type ReplicaRpcReplyError<Failure> =
  | { readonly kind: "failure"; readonly failure: Failure }
  | { readonly kind: ReplicaRpcSystemError };

export type ReplicaRpcReply<Success, Failure> =
  | { readonly id: string; readonly ok: true; readonly value: Success }
  | { readonly id: string; readonly ok: false; readonly error: ReplicaRpcReplyError<Failure> };

export interface ReplicaRpcDefinition<Kind extends string, Request, Success, Failure> {
  readonly kind: Kind;
  readonly encodeRequest: (
    request: ReplicaRpcRequest<Request>,
  ) => Effect.Effect<string, ParseResult.ParseError>;
  readonly decodeRequest: (
    json: unknown,
  ) => Effect.Effect<ReplicaRpcRequest<Request>, ParseResult.ParseError>;
  readonly encodeReply: (
    reply: ReplicaRpcReply<Success, Failure>,
  ) => Effect.Effect<string, ParseResult.ParseError>;
  readonly decodeReply: (
    json: unknown,
  ) => Effect.Effect<ReplicaRpcReply<Success, Failure>, ParseResult.ParseError>;
}

export interface ReplicaRpcHandler {
  readonly kind: string;
  readonly reply: (id: string, json: unknown) => Effect.Effect<string>;
}

interface DefineReplicaRpcOptions<
  Kind extends string,
  Request,
  RequestEncoded,
  Success,
  SuccessEncoded,
  Failure,
  FailureEncoded,
> {
  readonly kind: Kind;
  readonly request: Schema.Schema<Request, RequestEncoded>;
  readonly success: Schema.Schema<Success, SuccessEncoded>;
  readonly failure: Schema.Schema<Failure, FailureEncoded>;
}

export const defineReplicaRpc = <
  Kind extends string,
  Request,
  RequestEncoded,
  Success,
  SuccessEncoded,
  Failure,
  FailureEncoded,
>({
  kind,
  request,
  success,
  failure,
}: DefineReplicaRpcOptions<
  Kind,
  Request,
  RequestEncoded,
  Success,
  SuccessEncoded,
  Failure,
  FailureEncoded
>): ReplicaRpcDefinition<Kind, Request, Success, Failure> => {
  const requestSchema = Schema.Struct({
    ...ReplicaRpcRequestHeaderSchema.fields,
    payload: request,
  });
  const replySchema = Schema.Union(
    Schema.Struct({ id: Schema.NonEmptyString, ok: Schema.Literal(true), value: success }),
    Schema.Struct({
      id: Schema.NonEmptyString,
      ok: Schema.Literal(false),
      error: Schema.Union(
        Schema.Struct({ kind: Schema.Literal("failure"), failure }),
        Schema.Struct({ kind: ReplicaRpcSystemErrorSchema }),
      ),
    }),
  );

  return {
    kind,
    encodeRequest: Schema.encode(Schema.parseJson(requestSchema)),
    decodeRequest: Schema.decodeUnknown(requestSchema, { onExcessProperty: "error" }),
    encodeReply: Schema.encode(Schema.parseJson(replySchema)),
    decodeReply: Schema.decodeUnknown(replySchema, { onExcessProperty: "error" }),
  };
};

export const handleReplicaRpc = <Kind extends string, Request, Success, Failure, R>(
  definition: ReplicaRpcDefinition<Kind, Request, Success, Failure>,
  handler: (request: NoInfer<Request>) => Effect.Effect<NoInfer<Success>, NoInfer<Failure>, R>,
) => {
  const reply = Effect.fn("ReplicaRpc.reply")(function* (id: string, json: unknown) {
    const request = yield* Effect.option(definition.decodeRequest(json));

    const answer = yield* Option.match(request, {
      onNone: () =>
        Effect.succeed<ReplicaRpcReply<Success, Failure>>({
          id,
          ok: false,
          error: { kind: "invalidRequest" },
        }),
      onSome: ({ payload }) =>
        handler(payload).pipe(
          Effect.map((value): ReplicaRpcReply<Success, Failure> => ({ id, ok: true, value })),
          Effect.catchAll((failure) =>
            Effect.succeed<ReplicaRpcReply<Success, Failure>>({
              id,
              ok: false,
              error: { kind: "failure", failure },
            }),
          ),
          Effect.catchAllDefect((defect) =>
            Effect.logError("A replica RPC handler died", { kind: definition.kind, defect }).pipe(
              Effect.as<ReplicaRpcReply<Success, Failure>>({
                id,
                ok: false,
                error: { kind: "defect" },
              }),
            ),
          ),
        ),
    });

    return yield* definition.encodeReply(answer).pipe(
      Effect.catchTag("ParseError", () =>
        definition.encodeReply({ id, ok: false, error: { kind: "defect" } }),
      ),
      Effect.orDie,
    );
  });

  return Effect.map(
    Effect.context<R>(),
    (context): ReplicaRpcHandler => ({
      kind: definition.kind,
      reply: (id, json) => reply(id, json).pipe(Effect.provide(context)),
    }),
  );
};
