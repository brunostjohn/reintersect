import type { ActivityStreamEvent, TypingScope } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { describe, expect, it } from "@effect/vitest";
import { activityScopeKey } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test";
import { Duration, Effect, Layer, Mailbox, Option, TestClock } from "effect";
import { orgActivityChannel, RealtimeActivityService } from "@/services/realtimeActivity";
import { makeActivityBroker } from "./broker";
import { actorFor } from "./connections";

const ORG_ID = "org1";
const POST_ID = "post1";
const OTHER_POST_ID = "post2";
const FLUSH_INTERVAL = Duration.millis(100);
const SELF_HEAL_INTERVAL = Duration.seconds(15);

const BrokerTestLayer = RealtimeActivityService.Default.pipe(Layer.provideMerge(RedisTestLayer));

const postScope = { kind: "post", postId: POST_ID } as const;
const otherPostScope = { kind: "post", postId: OTHER_POST_ID } as const;

interface MakeConnectionOptions {
  readonly connectionId: string;
  readonly memberId: string;
  readonly watchedTypingScopes?: readonly TypingScope[];
  readonly observedPostIds?: readonly string[];
  readonly viewingPostId?: string | null;
}

const makeConnection = Effect.fn("realtimeActivity.brokerTest.makeConnection")(function* ({
  connectionId,
  memberId,
  watchedTypingScopes = [],
  observedPostIds = [],
  viewingPostId = null,
}: MakeConnectionOptions) {
  const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
  return {
    activeTyping: null,
    connectionId,
    lastSentTyping: new Map(),
    lastSentViewing: new Map(),
    mailbox,
    memberId,
    observedPostIds: new Set(observedPostIds),
    orgId: ORG_ID,
    userId: `${memberId}-user`,
    viewingPostId,
    watchedTypingScopes: new Map(
      watchedTypingScopes.map((scope) => [activityScopeKey(scope, memberId), scope]),
    ),
  } satisfies ConnectionState;
});

const expectNextSnapshot = Effect.fn("realtimeActivity.brokerTest.expectNextSnapshot")(function* (
  state: ConnectionState,
) {
  return yield* state.mailbox.take;
});

const expectNoSnapshot = Effect.fn("realtimeActivity.brokerTest.expectNoSnapshot")(function* (
  state: ConnectionState,
) {
  const snapshot = yield* state.mailbox.take.pipe(Effect.timeoutOption(Duration.zero));
  expect(Option.isNone(snapshot)).toBe(true);
});

const flushBroker = Effect.fn("realtimeActivity.brokerTest.flushBroker")(function* () {
  yield* Effect.yieldNow();
  yield* TestClock.adjust(FLUSH_INTERVAL);
  yield* Effect.yieldNow();
});

const publishInvalidation = Effect.fn("realtimeActivity.brokerTest.publishInvalidation")(function* (
  message: string,
) {
  const redis = yield* RedisClientService;
  const pubsub = yield* redis.subscribe(orgActivityChannel(ORG_ID));
  yield* pubsub.publish(message);
  yield* Effect.yieldNow();
});

describe("realtime activity broker", () => {
  it.effect("attaches and detaches a connection without delivering unrelated snapshots", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const state = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });

      yield* broker.attach(state);
      yield* broker.detach(state);
      yield* RealtimeActivityService.pipe(
        Effect.flatMap((activity) =>
          activity.pulseTyping({ scope: postScope, actor: actorFor(state), orgId: ORG_ID }),
        ),
      );
      yield* flushBroker();

      yield* expectNoSnapshot(state);
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("fans typing snapshots to scope watchers and filters each receiver", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const activity = yield* RealtimeActivityService;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });
      const bob = yield* makeConnection({
        connectionId: "conn-bob",
        memberId: "bob",
        watchedTypingScopes: [postScope],
      });
      const carol = yield* makeConnection({
        connectionId: "conn-carol",
        memberId: "carol",
        watchedTypingScopes: [otherPostScope],
      });

      yield* broker.attach(alice);
      yield* broker.attach(bob);
      yield* broker.attach(carol);
      yield* activity.pulseTyping({ scope: postScope, actor: actorFor(alice), orgId: ORG_ID });
      yield* flushBroker();

      expect(yield* expectNextSnapshot(bob)).toStrictEqual({
        kind: "typingSnapshot",
        memberIds: ["alice"],
        scope: postScope,
      });
      yield* expectNoSnapshot(alice);
      yield* expectNoSnapshot(carol);
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("fans viewing snapshots only to connections watching the post", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const activity = yield* RealtimeActivityService;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        observedPostIds: [POST_ID],
      });
      const bob = yield* makeConnection({
        connectionId: "conn-bob",
        memberId: "bob",
        viewingPostId: POST_ID,
      });
      const carol = yield* makeConnection({
        connectionId: "conn-carol",
        memberId: "carol",
        observedPostIds: [OTHER_POST_ID],
      });

      yield* broker.attach(alice);
      yield* broker.attach(bob);
      yield* broker.attach(carol);
      yield* activity.pulseViewing({ postId: POST_ID, actor: actorFor(alice), orgId: ORG_ID });
      yield* flushBroker();

      expect(yield* expectNextSnapshot(bob)).toStrictEqual({
        kind: "viewingSnapshot",
        memberIds: ["alice"],
        postId: POST_ID,
      });
      yield* expectNoSnapshot(alice);
      yield* expectNoSnapshot(carol);
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("coalesces repeated invalidations for a scope into one delivery", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const activity = yield* RealtimeActivityService;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });
      const bob = yield* makeConnection({
        connectionId: "conn-bob",
        memberId: "bob",
        watchedTypingScopes: [postScope],
      });
      const carol = yield* makeConnection({
        connectionId: "conn-carol",
        memberId: "carol",
        watchedTypingScopes: [postScope],
      });

      yield* broker.attach(alice);
      yield* broker.attach(bob);
      yield* broker.attach(carol);
      yield* activity.pulseTyping({
        scope: postScope,
        actor: actorFor(alice),
        orgId: ORG_ID,
        silent: true,
      });
      const payload = JSON.stringify({ scopeKey: activityScopeKey(postScope, alice.memberId) });
      yield* publishInvalidation(payload);
      yield* publishInvalidation(payload);
      yield* flushBroker();

      expect(yield* expectNextSnapshot(carol)).toStrictEqual({
        kind: "typingSnapshot",
        memberIds: ["alice"],
        scope: postScope,
      });
      yield* expectNoSnapshot(carol);
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("reindexes changed watched scopes", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const activity = yield* RealtimeActivityService;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });
      const bob = yield* makeConnection({ connectionId: "conn-bob", memberId: "bob" });

      yield* broker.attach(alice);
      alice.watchedTypingScopes = new Map([
        [activityScopeKey(otherPostScope, alice.memberId), otherPostScope],
      ]);
      yield* broker.reindex(alice);

      yield* activity.pulseTyping({ scope: postScope, actor: actorFor(bob), orgId: ORG_ID });
      yield* flushBroker();
      yield* expectNoSnapshot(alice);

      yield* activity.pulseTyping({ scope: otherPostScope, actor: actorFor(bob), orgId: ORG_ID });
      yield* flushBroker();

      expect(yield* expectNextSnapshot(alice)).toStrictEqual({
        kind: "typingSnapshot",
        memberIds: ["bob"],
        scope: otherPostScope,
      });
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("ignores malformed invalidation payloads", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });

      yield* broker.attach(alice);
      yield* publishInvalidation("not-json");
      yield* publishInvalidation(JSON.stringify({ nope: activityScopeKey(postScope, "bob") }));
      yield* flushBroker();

      yield* expectNoSnapshot(alice);
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("closes the org broker after the last detach", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const activity = yield* RealtimeActivityService;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });
      const bob = yield* makeConnection({ connectionId: "conn-bob", memberId: "bob" });

      yield* broker.attach(alice);
      yield* broker.detach(alice);
      yield* activity.pulseTyping({ scope: postScope, actor: actorFor(bob), orgId: ORG_ID });
      yield* flushBroker();

      yield* expectNoSnapshot(alice);
    }).pipe(Effect.provide(BrokerTestLayer)),
  );

  it.effect("self-heals watched scopes without a new invalidation", () =>
    Effect.gen(function* () {
      const broker = yield* makeActivityBroker;
      const activity = yield* RealtimeActivityService;
      const alice = yield* makeConnection({
        connectionId: "conn-alice",
        memberId: "alice",
        watchedTypingScopes: [postScope],
      });
      const bob = yield* makeConnection({ connectionId: "conn-bob", memberId: "bob" });

      yield* broker.attach(alice);
      yield* activity.pulseTyping({
        scope: postScope,
        actor: actorFor(bob),
        orgId: ORG_ID,
        silent: true,
      });
      yield* TestClock.adjust(SELF_HEAL_INTERVAL);
      yield* Effect.yieldNow();

      expect(yield* expectNextSnapshot(alice)).toStrictEqual({
        kind: "typingSnapshot",
        memberIds: ["bob"],
        scope: postScope,
      });
    }).pipe(Effect.provide(BrokerTestLayer)),
  );
});
