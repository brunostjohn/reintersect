import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectLinkInvalidError, RateLimitError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { rotateLink } from "./link";
import { BRUNO_PAID, readOnlyKey, seedSlackPeer } from "./testFixtures";
import { loadViewConversation } from "./view";
import { loadViewCircle } from "./viewCircle";
import {
  CONNECT_VIEW_INVALID_KEY_RATE_LIMIT,
  CONNECT_VIEW_OPENED_RATE_LIMIT,
  CONNECT_VIEW_RATE_LIMIT,
  loadViewContext,
} from "./viewContext";
import { loadViewConversations } from "./viewIndex";
import { recordViewOpened } from "./viewOpened";
import { loadViewReplies } from "./viewReplies";
import { startViewConversion } from "./viewStart";
import {
  minutesAfterBase,
  seedConnection,
  seedPost,
  seedReintersectOnlyConnection,
} from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const TOO_MANY_REQUESTS = new RateLimitError({ message: "Too many requests, try again shortly" });

const HEAD = ViewWindowRequest.Head();

const openedEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  return Array.filter(
    yield* posthog.getCapturedEvents,
    ({ event }) => event === "connect_view_opened",
  );
});

interface SpendViewBudgetOptions {
  readonly scope: "view" | "view-opened";
  readonly connectionId: string;
  readonly key: string;
  readonly limit: number;
}

const spendViewBudget = ({ scope, connectionId, key, limit }: SpendViewBudgetOptions) =>
  Effect.flatMap(RateLimiter.RateLimiter, (limiter) =>
    limiter.consume({
      key: `connect::${scope}::${connectionId}::${hashSecret(key)}`,
      limit,
      window: Duration.minutes(1),
      tokens: limit,
      algorithm: "token-bucket",
      onExceeded: "fail",
    }),
  );

describe("loadViewContext budgets", () => {
  it.effect("junk keys do not spend the budget of the valid key", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const junk = yield* Effect.forEach(
        Array.range(1, CONNECT_VIEW_INVALID_KEY_RATE_LIMIT + 1),
        (attempt) => Effect.exit(loadViewContext({ connectionId, key: `${key}${attempt}` })),
      );

      expect(junk[CONNECT_VIEW_INVALID_KEY_RATE_LIMIT - 1]).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );
      expect(junk[CONNECT_VIEW_INVALID_KEY_RATE_LIMIT]).toStrictEqual(Exit.fail(TOO_MANY_REQUESTS));

      const context = yield* loadViewContext({ connectionId, key });

      expect(context.connectionId).toBe(connectionId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("limits each link on its own and starts afresh after a rotation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key } = yield* seedConnection;

      yield* spendViewBudget({ scope: "view", connectionId, key, limit: CONNECT_VIEW_RATE_LIMIT });

      expect(yield* Effect.exit(loadViewContext({ connectionId, key }))).toStrictEqual(
        Exit.fail(TOO_MANY_REQUESTS),
      );

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      const secret = yield* db.teamConnectionSecret.findUniqueOrThrow({ where: { connectionId } });
      const rotatedKey = readOnlyKey({ id: connectionId, secret });
      const context = yield* loadViewContext({ connectionId, key: rotatedKey });

      expect(context.connectionId).toBe(connectionId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the opened beacon on its own budget, so beacons never starve reads", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      yield* spendViewBudget({
        scope: "view-opened",
        connectionId,
        key,
        limit: CONNECT_VIEW_OPENED_RATE_LIMIT,
      });

      const beacon = yield* Effect.exit(loadViewContext({ connectionId, key, budget: "opened" }));
      const read = yield* loadViewContext({ connectionId, key });

      expect(beacon).toStrictEqual(Exit.fail(TOO_MANY_REQUESTS));
      expect(read.connectionId).toBe(connectionId);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("loadViewContext Slack-only links", () => {
  it.effect("refuses reads, the beacon and the start of a connection without a Slack peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedReintersectOnlyConnection;
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
      });
      const target = { connectionId, key };

      const refused = yield* Effect.all([
        Effect.exit(loadViewCircle(target)),
        Effect.exit(loadViewConversations({ ...target, request: HEAD, limit: 10 })),
        Effect.exit(loadViewConversation({ ...target, postId: post.id })),
        Effect.exit(loadViewReplies({ ...target, postId: post.id, request: HEAD, limit: 10 })),
        Effect.exit(recordViewOpened({ ...target, opened: { kind: "circle" } })),
        Effect.exit(startViewConversion(target)),
      ]);

      expect(refused).toStrictEqual(Array.replicate(Exit.fail(new ConnectLinkInvalidError()), 6));
      expect(yield* openedEvents).toStrictEqual([]);
      expect(yield* db.connectInvite.count({ where: { connectionId } })).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps serving the link while the Slack peer is live or disconnected", () =>
    Effect.gen(function* () {
      const live = yield* seedConnection;
      const ended = yield* seedReintersectOnlyConnection;

      yield* seedSlackPeer({ connectionId: ended.connectionId, status: "disconnected" });

      const liveCircle = yield* loadViewCircle(live);
      const endedCircle = yield* loadViewCircle(ended);

      yield* recordViewOpened({ ...ended, opened: { kind: "circle" } });

      expect(liveCircle.connectionId).toBe(live.connectionId);
      expect(Array.map(endedCircle.peers, ({ kind, status }) => ({ kind, status }))).toStrictEqual([
        { kind: "reintersect", status: "active" },
        { kind: "slack", status: "disconnected" },
      ]);
      expect(yield* openedEvents).toMatchObject([
        { properties: { target_connection_id: ended.connectionId, kind: "circle" } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
