import type { ReplicaRpcDefinition, ReplicaRpcHandler } from "#collab/ownership/rpcContract";
import { createId } from "@paralleldrive/cuid2";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  Array,
  Clock,
  Deferred,
  Duration,
  Effect,
  FiberSet,
  HashMap,
  Option,
  Predicate,
  Ref,
  Schedule,
  Schema,
  Stream,
} from "effect";
import { STORY_COLLAB_RPC_TIMEOUT } from "#collab/config";
import { ReplicaIdentity } from "#collab/ownership/replica";
import {
  ReplicaRpcRequestHeaderSchema,
  ReplicaRpcSystemErrorSchema,
} from "#collab/ownership/rpcContract";
import { StoryOwnerUnavailableError } from "#collab/types";

const CHANNEL_PREFIX = "reintersect::collab";

const REPLICA_RPC_RESUBSCRIBE = Schedule.exponential("500 millis").pipe(
  Schedule.union(Schedule.spaced("30 seconds")),
  Schedule.jittered,
);

const REQUEST_CHANNEL_PREFIX = `${CHANNEL_PREFIX}::rpc::`;

const requestChannel = (replicaKey: string) => `${REQUEST_CHANNEL_PREFIX}${replicaKey}`;

const replyChannel = (replicaKey: string) => `${CHANNEL_PREFIX}::rpc-reply::${replicaKey}`;

const ReplyHeaderSchema = Schema.Struct({ id: Schema.NonEmptyString });

const SystemReplyJsonSchema = Schema.parseJson(
  Schema.Struct({
    id: Schema.NonEmptyString,
    ok: Schema.Literal(false),
    error: Schema.Struct({ kind: ReplicaRpcSystemErrorSchema }),
  }),
);

export class ReplicaRpcRejectedError extends Schema.TaggedError<ReplicaRpcRejectedError>()(
  "ReplicaRpcRejectedError",
  {
    to: Schema.String,
    kind: Schema.String,
    reason: Schema.Literal("defect", "unknownKind", "invalidRequest", "invalidReply"),
  },
) {}

export interface ReplicaRpcCallOptions<Request, Success, Failure> {
  readonly definition: ReplicaRpcDefinition<string, Request, Success, Failure>;
  readonly storyId: string;
  readonly to: string;
  readonly payload: NoInfer<Request>;
  readonly timeout?: Duration.DurationInput;
}

interface ReplicaRpcEnvelope<Header> {
  readonly header: Header;
  readonly json: unknown;
}

interface ConsumeReplicaRpcChannelOptions<R> {
  readonly channel: string;
  readonly onReady: Effect.Effect<unknown>;
  readonly onDrop: Effect.Effect<unknown>;
  readonly onMessage: (message: string) => Effect.Effect<unknown, never, R>;
}

const readEnvelope = <Header, HeaderEncoded>(
  header: Schema.Schema<Header, HeaderEncoded>,
  message: string,
) =>
  Schema.decodeOption(Schema.parseJson())(message).pipe(
    Option.flatMap((json) =>
      Option.map(
        Schema.decodeUnknownOption(header)(json),
        (decoded): ReplicaRpcEnvelope<Header> => ({ header: decoded, json }),
      ),
    ),
  );

export class ReplicaRpc extends Effect.Service<ReplicaRpc>()(
  "@reintersect/backend/collab/ReplicaRpc",
  {
    dependencies: [ReplicaIdentity.Default],
    scoped: Effect.gen(function* () {
      const { replicaKey } = yield* ReplicaIdentity;
      const redis = yield* RedisClientService;

      const pending = yield* Ref.make(
        HashMap.empty<string, Deferred.Deferred<Option.Option<unknown>>>(),
      );
      const repliesReady = yield* Ref.make(yield* Deferred.make<void>());
      const serving = yield* Ref.make(false);

      const publish = (channel: string, message: string) =>
        redis.subscribe(channel).pipe(Effect.flatMap((pubsub) => pubsub.publish(message)));

      const consume = <R>({
        channel,
        onReady,
        onDrop,
        onMessage,
      }: ConsumeReplicaRpcChannelOptions<R>) =>
        redis.subscribe(channel).pipe(
          Effect.flatMap((pubsub) => pubsub.subscribe),
          Effect.tap(() => onReady),
          Effect.flatMap(Stream.runForEach(onMessage)),
          Effect.scoped,
          Effect.ensuring(onDrop),
          Effect.tapError((error) =>
            Effect.logWarning("A replica RPC subscription dropped", {
              channel,
              cause: error.cause._tag,
            }),
          ),
          Effect.retry(REPLICA_RPC_RESUBSCRIBE),
          Effect.repeat(REPLICA_RPC_RESUBSCRIBE),
        );

      const settleDroppedReplies = Effect.gen(function* () {
        const gate = yield* Ref.get(repliesReady);
        const reopened = yield* Deferred.isDone(gate);

        yield* Deferred.make<void>().pipe(
          Effect.flatMap((next) => Ref.set(repliesReady, next)),
          Effect.when(() => reopened),
        );

        const orphaned = yield* Ref.getAndSet(pending, HashMap.empty());

        yield* Effect.forEach(
          HashMap.values(orphaned),
          (reply) => Deferred.succeed(reply, Option.none()),
          { discard: true },
        );
      });

      const settleReply = ({ header, json }: ReplicaRpcEnvelope<typeof ReplyHeaderSchema.Type>) =>
        Ref.modify(
          pending,
          (current) =>
            [HashMap.get(current, header.id), HashMap.remove(current, header.id)] as const,
        ).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (reply) => Deferred.succeed(reply, Option.some(json)),
            }),
          ),
        );

      yield* consume({
        channel: replyChannel(replicaKey),
        onReady: Effect.flatMap(Ref.get(repliesReady), (gate) => Deferred.succeed(gate, undefined)),
        onDrop: settleDroppedReplies,
        onMessage: (message) =>
          Option.match(readEnvelope(ReplyHeaderSchema, message), {
            onNone: () => Effect.void,
            onSome: settleReply,
          }),
      }).pipe(Effect.forkScoped);

      const call = Effect.fn("ReplicaRpc.call")(function* <Request, Success, Failure>({
        definition,
        storyId,
        to,
        payload,
        timeout = STORY_COLLAB_RPC_TIMEOUT,
      }: ReplicaRpcCallOptions<Request, Success, Failure>) {
        const { kind } = definition;
        const id = yield* Effect.sync(createId);
        const reply = yield* Deferred.make<Option.Option<unknown>>();

        yield* Effect.annotateCurrentSpan({
          storyId,
          "collab.rpc.kind": kind,
          "collab.rpc.to": to,
        });

        const answered = yield* Effect.gen(function* () {
          yield* Effect.flatMap(Ref.get(repliesReady), Deferred.await);

          const now = yield* Clock.currentTimeMillis;
          const deadline = now + Math.ceil(Duration.toMillis(timeout));
          const message = yield* definition
            .encodeRequest({ id, from: replicaKey, deadline, kind, payload })
            .pipe(Effect.orDie);

          yield* Ref.update(pending, HashMap.set(id, reply));

          const receivers = yield* publish(requestChannel(to), message).pipe(
            Effect.catchTag("RedisError", () =>
              Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
            ),
          );

          if (receivers === 0) {
            return yield* new StoryOwnerUnavailableError({ storyId, reason: "unreachable" });
          }

          return yield* Deferred.await(reply);
        }).pipe(
          Effect.timeoutFail({
            duration: timeout,
            onTimeout: () => new StoryOwnerUnavailableError({ storyId, reason: "timeout" }),
          }),
          Effect.ensuring(Ref.update(pending, HashMap.remove(id))),
        );
        const json = yield* Option.match(answered, {
          onNone: () =>
            Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
          onSome: Effect.succeed,
        });
        const decoded = yield* definition
          .decodeReply(json)
          .pipe(
            Effect.catchTag("ParseError", () =>
              Effect.fail(new ReplicaRpcRejectedError({ to, kind, reason: "invalidReply" })),
            ),
          );

        if (decoded.ok) return decoded.value;
        if (decoded.error.kind === "failure") return yield* Effect.fail(decoded.error.failure);

        return yield* new ReplicaRpcRejectedError({ to, kind, reason: decoded.error.kind });
      });

      const serve = Effect.fn("ReplicaRpc.serve")(function* (
        handlers: ReadonlyArray<ReplicaRpcHandler>,
      ) {
        const table = HashMap.fromIterable(
          Array.map(handlers, (handler) => [handler.kind, handler] as const),
        );

        if (HashMap.size(table) < handlers.length) {
          return yield* Effect.dieMessage("Each replica RPC kind takes exactly one handler.");
        }

        const claimed = yield* Ref.getAndSet(serving, true);

        if (claimed) return yield* Effect.dieMessage("This replica already serves RPC requests.");

        yield* Effect.addFinalizer(() => Ref.set(serving, false));

        const fibers = yield* FiberSet.make<void>();
        const ready = yield* Deferred.make<void>();

        const answer = Effect.fn("ReplicaRpc.answer")(function* ({
          header,
          json,
        }: ReplicaRpcEnvelope<typeof ReplicaRpcRequestHeaderSchema.Type>) {
          const now = yield* Clock.currentTimeMillis;

          if (now >= header.deadline) {
            return yield* Effect.logDebug("Dropped an expired replica RPC request", {
              kind: header.kind,
            });
          }

          const reply = yield* Option.match(HashMap.get(table, header.kind), {
            onNone: () =>
              Schema.encode(SystemReplyJsonSchema)({
                id: header.id,
                ok: false,
                error: { kind: "unknownKind" },
              }).pipe(Effect.orDie, Effect.asSome),
            onSome: (handler) =>
              handler
                .reply(header.id, json)
                .pipe(Effect.timeoutOption(Duration.millis(header.deadline - now))),
          });

          if (Option.isNone(reply)) {
            return yield* Effect.logWarning("A replica RPC handler missed its deadline", {
              kind: header.kind,
            });
          }

          yield* publish(replyChannel(header.from), reply.value).pipe(
            Effect.catchTag("RedisError", () =>
              Effect.logWarning("Couldn't publish a replica RPC reply", { kind: header.kind }),
            ),
          );
        });

        yield* consume({
          channel: requestChannel(replicaKey),
          onReady: Deferred.succeed(ready, undefined),
          onDrop: Effect.void,
          onMessage: (message) =>
            Option.match(readEnvelope(ReplicaRpcRequestHeaderSchema, message), {
              onNone: () => Effect.void,
              onSome: (request) => FiberSet.run(fibers, answer(request)),
            }),
        }).pipe(Effect.forkScoped);

        return yield* Deferred.await(ready);
      });

      const servingReplicas = Effect.tryPromise({
        try: () => redis.getConnection.pubsub("CHANNELS", `${REQUEST_CHANNEL_PREFIX}*`),
        catch: (error) =>
          new RedisError({
            cause: new RedisGenericCause({
              message: "Failed to list the replicas serving story requests.",
              originalError: Option.some(error),
            }),
          }),
      }).pipe(
        Effect.map((channels) =>
          Array.filterMap(channels, (channel) =>
            Option.map(Option.liftPredicate(channel, Predicate.isString), (named) =>
              named.slice(REQUEST_CHANNEL_PREFIX.length),
            ),
          ),
        ),
        Effect.withSpan("ReplicaRpc.servingReplicas"),
      );

      return { call, serve, servingReplicas };
    }),
  },
) {}
