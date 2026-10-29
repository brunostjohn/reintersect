import type { RedisPubSub } from "@reintersect/effect/services/redis";
import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  Array,
  Cause,
  Context,
  Effect,
  Equal,
  Exit,
  Fiber,
  HashMap,
  Layer,
  Option,
  Queue,
  Ref,
  Schema,
  Stream,
  TestClock,
} from "effect";
import { STORY_COLLAB_RPC_TIMEOUT } from "#collab/config";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc, ReplicaRpcRejectedError } from "#collab/ownership/rpc";
import { defineReplicaRpc, handleReplicaRpc } from "#collab/ownership/rpcContract";
import { StoryOwnerUnavailableError } from "#collab/types";

class EchoRefusedError extends Schema.TaggedError<EchoRefusedError>()("EchoRefusedError", {
  reason: Schema.String,
}) {}

const EchoRpc = defineReplicaRpc({
  kind: "echo",
  request: Schema.Struct({ text: Schema.String }),
  success: Schema.Struct({ text: Schema.String, servedBy: Schema.String }),
  failure: EchoRefusedError,
});

const PingRpc = defineReplicaRpc({
  kind: "ping",
  request: Schema.Struct({}),
  success: Schema.Literal("pong"),
  failure: Schema.Never,
});

class Greeting extends Context.Tag("@reintersect/backend/test/Greeting")<Greeting, string>() {}

const STORY_ID = "story-rpc";

const SERVER_REQUESTS = "reintersect::collab::rpc::server";

const PROBE_REPLIES = "reintersect::collab::rpc-reply::probe";

type Subscribers = HashMap.HashMap<string, ReadonlyArray<Queue.Queue<string>>>;

const memoryRedis = Effect.gen(function* () {
  const subscribers = yield* Ref.make<Subscribers>(HashMap.empty());

  const channel = (name: string) => {
    const publish = (message: string) =>
      Ref.get(subscribers).pipe(
        Effect.map((current) => Option.getOrElse(HashMap.get(current, name), () => [])),
        Effect.tap((queues) =>
          Effect.forEach(queues, (queue) => Queue.offer(queue, message), { discard: true }),
        ),
        Effect.map((queues) => queues.length),
      );

    return {
      publish,
      publishAll: (messages: Iterable<string>) =>
        Effect.forEach(messages, publish, { discard: true }).pipe(Effect.as(true)),
      subscribe: Effect.acquireRelease(
        Queue.unbounded<string>().pipe(
          Effect.tap((queue) =>
            Ref.update(
              subscribers,
              HashMap.modifyAt(name, (queues) =>
                Option.some(
                  Array.append(
                    Option.getOrElse(queues, () => []),
                    queue,
                  ),
                ),
              ),
            ),
          ),
        ),
        (queue) =>
          Ref.update(subscribers, (current) =>
            HashMap.modify(current, name, (queues) =>
              Array.filter(queues, (other) => other !== queue),
            ),
          ),
      ).pipe(Effect.map(Stream.fromQueue)),
    } satisfies RedisPubSub<string>;
  };

  return {
    channel,
    layer: Layer.succeed(RedisClientService, {
      subscribe: (name: string) => Effect.succeed(channel(name)),
    } as never),
  };
});

const replica = (redis: Layer.Layer<RedisClientService>, replicaKey: string) =>
  Layer.build(
    ReplicaRpc.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.succeed(ReplicaIdentity, ReplicaIdentity.make({ replicaKey }))),
      Layer.provide(redis),
      Layer.fresh,
    ),
  ).pipe(Effect.map(Context.get(ReplicaRpc)));

const cluster = Effect.gen(function* () {
  const redis = yield* memoryRedis;
  const client = yield* replica(redis.layer, "client");
  const server = yield* replica(redis.layer, "server");
  const seen = yield* Queue.unbounded<string>();

  return { redis, client, server, seen };
});

const echo = (seen: Queue.Queue<string>) =>
  handleReplicaRpc(EchoRpc, ({ text }) =>
    Effect.gen(function* () {
      yield* Queue.offer(seen, text);

      if (text === "refuse") return yield* new EchoRefusedError({ reason: "refused" });
      if (text === "die") return yield* Effect.die(new Error("secret handler detail"));
      if (text === "hang") return yield* Effect.never;

      return { text, servedBy: "server" };
    }),
  );

const firstReply = (replies: Stream.Stream<string>) =>
  Stream.runHead(replies).pipe(Effect.map(Option.map((message) => JSON.parse(message))));

describe("ReplicaRpc", () => {
  it.scoped("round-trips a request to the replica that serves it", () =>
    Effect.gen(function* () {
      const { client, server, seen } = yield* cluster;

      yield* server.serve([yield* echo(seen)]);

      const reply = yield* client.call({
        definition: EchoRpc,
        storyId: STORY_ID,
        to: "server",
        payload: { text: "hello" },
      });

      expect(reply).toEqual({ text: "hello", servedBy: "server" });
    }),
  );

  it.scoped("serves handlers that bring their own requirements", () =>
    Effect.gen(function* () {
      const { client, server } = yield* cluster;
      const handlers = yield* Effect.all([
        handleReplicaRpc(EchoRpc, ({ text }) =>
          Effect.map(Greeting, (greeting) => ({ text: `${greeting} ${text}`, servedBy: "server" })),
        ).pipe(Effect.provideService(Greeting, "hi")),
        handleReplicaRpc(PingRpc, () => Effect.succeed("pong" as const)),
      ]);

      yield* server.serve(handlers);

      const echoed = yield* client.call({
        definition: EchoRpc,
        storyId: STORY_ID,
        to: "server",
        payload: { text: "there" },
      });
      const pong = yield* client.call({
        definition: PingRpc,
        storyId: STORY_ID,
        to: "server",
        payload: {},
      });

      expect(echoed).toEqual({ text: "hi there", servedBy: "server" });
      expect(pong).toBe("pong");
    }),
  );

  it.scoped("carries a typed handler failure back to the caller", () =>
    Effect.gen(function* () {
      const { client, server, seen } = yield* cluster;

      yield* server.serve([yield* echo(seen)]);

      const exit = yield* client
        .call({ definition: EchoRpc, storyId: STORY_ID, to: "server", payload: { text: "refuse" } })
        .pipe(Effect.exit);

      expect(Equal.equals(exit, Exit.fail(new EchoRefusedError({ reason: "refused" })))).toBe(true);
    }),
  );

  it.scoped("times out when the serving replica never answers", () =>
    Effect.gen(function* () {
      const { client, server, seen } = yield* cluster;

      yield* server.serve([yield* echo(seen)]);

      const pending = yield* client
        .call({ definition: EchoRpc, storyId: STORY_ID, to: "server", payload: { text: "hang" } })
        .pipe(Effect.exit, Effect.fork);

      expect(yield* Queue.take(seen)).toBe("hang");

      yield* TestClock.adjust(STORY_COLLAB_RPC_TIMEOUT);

      const exit = yield* Fiber.join(pending);

      expect(
        Equal.equals(
          exit,
          Exit.fail(new StoryOwnerUnavailableError({ storyId: STORY_ID, reason: "timeout" })),
        ),
      ).toBe(true);
    }),
  );

  it.scoped("fails fast when no replica listens on the target channel", () =>
    Effect.gen(function* () {
      const { client } = yield* cluster;

      const exit = yield* client
        .call({ definition: EchoRpc, storyId: STORY_ID, to: "gone", payload: { text: "hello" } })
        .pipe(Effect.exit);

      expect(
        Equal.equals(
          exit,
          Exit.fail(new StoryOwnerUnavailableError({ storyId: STORY_ID, reason: "unreachable" })),
        ),
      ).toBe(true);
    }),
  );

  it.scoped("rejects a kind the target replica does not serve", () =>
    Effect.gen(function* () {
      const { client, server, seen } = yield* cluster;

      yield* server.serve([yield* echo(seen)]);

      const exit = yield* client
        .call({ definition: PingRpc, storyId: STORY_ID, to: "server", payload: {} })
        .pipe(Effect.exit);

      expect(
        Equal.equals(
          exit,
          Exit.fail(
            new ReplicaRpcRejectedError({ to: "server", kind: "ping", reason: "unknownKind" }),
          ),
        ),
      ).toBe(true);
    }),
  );

  it.scoped("reports a handler defect without its details", () =>
    Effect.gen(function* () {
      const { client, redis, server, seen } = yield* cluster;
      const replies = yield* redis.channel(PROBE_REPLIES).subscribe;

      yield* server.serve([yield* echo(seen)]);
      yield* redis.channel(SERVER_REQUESTS).publish(
        JSON.stringify({
          id: "req_die",
          from: "probe",
          deadline: 5000,
          kind: "echo",
          payload: { text: "die" },
        }),
      );

      const wire = yield* firstReply(replies);
      const exit = yield* client
        .call({ definition: EchoRpc, storyId: STORY_ID, to: "server", payload: { text: "die" } })
        .pipe(Effect.exit);

      expect(wire).toEqual(Option.some({ id: "req_die", ok: false, error: { kind: "defect" } }));
      expect(
        Equal.equals(
          exit,
          Exit.fail(new ReplicaRpcRejectedError({ to: "server", kind: "echo", reason: "defect" })),
        ),
      ).toBe(true);
    }),
  );

  it.scoped("drops requests that arrive past their deadline", () =>
    Effect.gen(function* () {
      const { redis, server, seen } = yield* cluster;
      const replies = yield* redis.channel(PROBE_REPLIES).subscribe;
      const requests = redis.channel(SERVER_REQUESTS);

      yield* server.serve([yield* echo(seen)]);
      yield* TestClock.adjust("1 second");
      yield* requests.publish(
        JSON.stringify({
          id: "req_expired",
          from: "probe",
          deadline: 1000,
          kind: "echo",
          payload: { text: "expired" },
        }),
      );
      yield* requests.publish(
        JSON.stringify({
          id: "req_fresh",
          from: "probe",
          deadline: 4000,
          kind: "echo",
          payload: { text: "fresh" },
        }),
      );

      const wire = yield* firstReply(replies);

      expect(wire).toEqual(
        Option.some({ id: "req_fresh", ok: true, value: { text: "fresh", servedBy: "server" } }),
      );
      expect([...(yield* Queue.takeAll(seen))]).toEqual(["fresh"]);
    }),
  );

  it.scoped("skips garbage and answers an invalid payload with invalidRequest", () =>
    Effect.gen(function* () {
      const { redis, server, seen } = yield* cluster;
      const replies = yield* redis.channel(PROBE_REPLIES).subscribe;
      const requests = redis.channel(SERVER_REQUESTS);

      yield* server.serve([yield* echo(seen)]);
      yield* requests.publish("not json");
      yield* requests.publish(JSON.stringify({ id: "req_headless", kind: "echo" }));
      yield* requests.publish(
        JSON.stringify({
          id: "req_bad",
          from: "probe",
          deadline: 5000,
          kind: "echo",
          payload: { text: "hello", extra: true },
        }),
      );

      const wire = yield* firstReply(replies);

      expect(wire).toEqual(
        Option.some({ id: "req_bad", ok: false, error: { kind: "invalidRequest" } }),
      );
      expect([...(yield* Queue.takeAll(seen))]).toEqual([]);
    }),
  );

  it.scoped("sends the request envelope and rejects a malformed reply", () =>
    Effect.gen(function* () {
      const { client, redis } = yield* cluster;
      const requests = yield* redis.channel("reintersect::collab::rpc::impostor").subscribe;

      const pending = yield* client
        .call({
          definition: EchoRpc,
          storyId: STORY_ID,
          to: "impostor",
          payload: { text: "hello" },
        })
        .pipe(Effect.exit, Effect.fork);
      const request = yield* firstReply(requests);
      const id = Option.match(request, { onNone: () => "", onSome: (envelope) => envelope.id });

      yield* redis
        .channel("reintersect::collab::rpc-reply::client")
        .publish(JSON.stringify({ id, ok: true, value: { text: 1 } }));

      const exit = yield* Fiber.join(pending);

      expect(request).toEqual(
        Option.some({
          id,
          from: "client",
          deadline: 3000,
          kind: "echo",
          payload: { text: "hello" },
        }),
      );
      expect(
        Equal.equals(
          exit,
          Exit.fail(
            new ReplicaRpcRejectedError({ to: "impostor", kind: "echo", reason: "invalidReply" }),
          ),
        ),
      ).toBe(true);
    }),
  );

  it.scoped("refuses a second serve and duplicate kinds", () =>
    Effect.gen(function* () {
      const { client, server, seen } = yield* cluster;

      const duplicate = yield* server
        .serve([yield* echo(seen), yield* echo(seen)])
        .pipe(Effect.exit);

      yield* server.serve([yield* echo(seen)]);

      const second = yield* server.serve([yield* echo(seen)]).pipe(Effect.exit);
      const reply = yield* client.call({
        definition: EchoRpc,
        storyId: STORY_ID,
        to: "server",
        payload: { text: "still serving" },
      });

      expect(Exit.isFailure(duplicate) && Cause.isDie(duplicate.cause)).toBe(true);
      expect(Exit.isFailure(second) && Cause.isDie(second.cause)).toBe(true);
      expect(reply).toEqual({ text: "still serving", servedBy: "server" });
    }),
  );
});
