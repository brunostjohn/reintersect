import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import {
  Clock,
  Context,
  Duration,
  Effect,
  Equal,
  Exit,
  Layer,
  Option,
  Schema,
  Stream,
} from "effect";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc, ReplicaRpcRejectedError } from "#collab/ownership/rpc";
import { defineReplicaRpc, handleReplicaRpc } from "#collab/ownership/rpcContract";
import { StoryOwnerUnavailableError } from "#collab/types";

class EchoRefusedError extends Schema.TaggedError<EchoRefusedError>()("EchoRefusedError", {
  reason: Schema.String,
}) {}

const STORY_ID = "story-rpc";

const EchoRpc = defineReplicaRpc({
  kind: "echo",
  request: Schema.Struct({ text: Schema.String }),
  success: Schema.Struct({ text: Schema.String }),
  failure: EchoRefusedError,
});

const PingRpc = defineReplicaRpc({
  kind: "ping",
  request: Schema.Struct({}),
  success: Schema.Literal("pong"),
  failure: Schema.Never,
});

const echo = handleReplicaRpc(EchoRpc, ({ text }) =>
  Effect.gen(function* () {
    if (text === "refuse") return yield* new EchoRefusedError({ reason: "refused" });
    if (text === "hang") return yield* Effect.never;

    return { text };
  }),
);

const replica = (replicaKey: string) =>
  Layer.build(
    ReplicaRpc.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.succeed(ReplicaIdentity, ReplicaIdentity.make({ replicaKey }))),
      Layer.fresh,
    ),
  ).pipe(Effect.map(Context.get(ReplicaRpc)));

const cluster = Effect.gen(function* () {
  const clientKey = `client-${createId()}`;
  const serverKey = `server-${createId()}`;
  const client = yield* replica(clientKey);
  const server = yield* replica(serverKey);

  yield* server.serve([yield* echo]);

  return { client, clientKey, server, serverKey };
});

describe("ReplicaRpc over Redis", () => {
  it.scopedLive("round-trips success and typed failure between two replicas", () =>
    Effect.gen(function* () {
      const { client, serverKey } = yield* cluster;

      const reply = yield* client.call({
        definition: EchoRpc,
        storyId: STORY_ID,
        to: serverKey,
        payload: { text: "hello" },
      });
      const refused = yield* client
        .call({
          definition: EchoRpc,
          storyId: STORY_ID,
          to: serverKey,
          payload: { text: "refuse" },
        })
        .pipe(Effect.exit);

      expect(reply).toEqual({ text: "hello" });
      expect(Equal.equals(refused, Exit.fail(new EchoRefusedError({ reason: "refused" })))).toBe(
        true,
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.scopedLive("fails on an unreachable replica, an unknown kind and a timeout", () =>
    Effect.gen(function* () {
      const { client, serverKey } = yield* cluster;

      const unreachable = yield* client
        .call({
          definition: EchoRpc,
          storyId: STORY_ID,
          to: `missing-${createId()}`,
          payload: { text: "hello" },
        })
        .pipe(Effect.exit);
      const unknownKind = yield* client
        .call({ definition: PingRpc, storyId: STORY_ID, to: serverKey, payload: {} })
        .pipe(Effect.exit);
      const timedOut = yield* client
        .call({
          definition: EchoRpc,
          storyId: STORY_ID,
          to: serverKey,
          payload: { text: "hang" },
          timeout: Duration.millis(200),
        })
        .pipe(Effect.exit);

      expect(
        Equal.equals(
          unreachable,
          Exit.fail(new StoryOwnerUnavailableError({ storyId: STORY_ID, reason: "unreachable" })),
        ),
      ).toBe(true);
      expect(
        Equal.equals(
          unknownKind,
          Exit.fail(
            new ReplicaRpcRejectedError({ to: serverKey, kind: "ping", reason: "unknownKind" }),
          ),
        ),
      ).toBe(true);
      expect(
        Equal.equals(
          timedOut,
          Exit.fail(new StoryOwnerUnavailableError({ storyId: STORY_ID, reason: "timeout" })),
        ),
      ).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.scopedLive("drops an expired request and answers the next one on the wire", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const { serverKey } = yield* cluster;
      const probe = `probe-${createId()}`;
      const replies = yield* redis
        .subscribe(`reintersect::collab::rpc-reply::${probe}`)
        .pipe(Effect.flatMap((pubsub) => pubsub.subscribe));
      const requests = yield* redis.subscribe(`reintersect::collab::rpc::${serverKey}`);
      const now = yield* Clock.currentTimeMillis;

      yield* requests.publish(
        JSON.stringify({
          id: "req_expired",
          from: probe,
          deadline: now - 1000,
          kind: "echo",
          payload: { text: "expired" },
        }),
      );
      yield* requests.publish(
        JSON.stringify({
          id: "req_bad",
          from: probe,
          deadline: now + 5000,
          kind: "echo",
          payload: { text: 7 },
        }),
      );

      const wire = yield* Stream.runHead(replies).pipe(
        Effect.map(Option.map((message) => JSON.parse(message))),
      );

      expect(wire).toEqual(
        Option.some({ id: "req_bad", ok: false, error: { kind: "invalidRequest" } }),
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
