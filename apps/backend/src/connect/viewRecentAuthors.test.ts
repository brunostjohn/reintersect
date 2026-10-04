import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { Array, Effect, Layer } from "effect";
import { createServerTestLayer, seedAppConversation, seedAppStream } from "#__test__/index";
import { loadViewCircle } from "./viewCircle";
import {
  minutesAfterBase,
  seedAgentActor,
  seedConnection,
  seedPost,
  seedReply,
} from "./viewTestFixtures";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const seedSlackPerson = Effect.fn("test.seedSlackPerson")(function* (sourcePeerId: string) {
  const db = yield* PrismaService;

  const id = createId();

  return yield* db.actor.create({
    data: {
      id,
      kind: "external",
      displayName: `Person ${id}`,
      sourcePeerId,
      externalUserId: `U_${id}`,
      externalWorkspaceName: "Rocicorp",
    },
  });
});

describe("connect view recent authors", () => {
  it.effect(
    "lists who posted or replied most recently, never through internal or agent replies",
    () =>
      Effect.gen(function* () {
        const { teamId, connectionId, key, externalActorId } = yield* seedConnection;
        const agent = yield* seedAgentActor;

        const launch = yield* seedPost({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: "Launch plan",
          createdAt: minutesAfterBase(0),
        });

        yield* seedPost({
          teamId,
          authorId: FABIA_MEMBER_ID,
          title: "Open question",
          createdAt: minutesAfterBase(1),
        });
        yield* seedReply({
          postId: launch.id,
          authorId: externalActorId,
          createdAt: minutesAfterBase(3),
          text: "Works for us",
        });
        yield* seedReply({
          postId: launch.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(9),
          text: "Internal note",
          internal: true,
        });
        yield* seedReply({
          postId: launch.id,
          authorId: agent.id,
          createdAt: minutesAfterBase(10),
          text: "Agent summary",
        });

        const circle = yield* loadViewCircle({ connectionId, key });

        expect(Array.map(circle.recentAuthors, ({ id }) => id)).toStrictEqual([
          externalActorId,
          FABIA_MEMBER_ID,
          BRUNO_MEMBER_ID,
        ]);
        expect(circle.recentAuthors[0]).toMatchObject({
          name: "Aaron",
          kind: "external",
          workspaceName: "Rocicorp",
          peerKind: "slack",
        });
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "leaves out agent posts, app-stream conversations and threads under internal or agent replies",
    () =>
      Effect.gen(function* () {
        const { teamId, connectionId, key, slackPeerId, externalActorId } = yield* seedConnection;
        const agent = yield* seedAgentActor;
        const people = yield* Effect.all({
          underInternal: seedSlackPerson(slackPeerId),
          underAgent: seedSlackPerson(slackPeerId),
          onAgentPost: seedSlackPerson(slackPeerId),
          onAppConversation: seedSlackPerson(slackPeerId),
        });

        const launch = yield* seedPost({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: "Launch plan",
          createdAt: minutesAfterBase(0),
        });
        const shared = yield* seedReply({
          postId: launch.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(1),
          text: "Shared answer",
        });
        const internal = yield* seedReply({
          postId: launch.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(3),
          text: "Internal note",
          internal: true,
        });
        const agentReply = yield* seedReply({
          postId: launch.id,
          authorId: agent.id,
          createdAt: minutesAfterBase(5),
          text: "Agent summary",
        });
        const agentPost = yield* seedPost({
          teamId,
          authorId: agent.id,
          title: "Agent digest",
          createdAt: minutesAfterBase(7),
        });
        const appStreamId = yield* seedAppStream({ teamId });
        const appPostId = yield* seedAppConversation({
          teamId,
          appStreamId,
          lastAppActivityAt: minutesAfterBase(9),
        });

        yield* seedReply({
          postId: launch.id,
          authorId: externalActorId,
          createdAt: minutesAfterBase(2),
          text: "Thanks",
          parent: shared,
        });
        yield* seedReply({
          postId: launch.id,
          authorId: people.underInternal.id,
          createdAt: minutesAfterBase(4),
          text: "Under the internal note",
          parent: internal,
        });
        yield* seedReply({
          postId: launch.id,
          authorId: people.underAgent.id,
          createdAt: minutesAfterBase(6),
          text: "Under the agent summary",
          parent: agentReply,
        });
        yield* seedReply({
          postId: agentPost.id,
          authorId: people.onAgentPost.id,
          createdAt: minutesAfterBase(8),
          text: "On the agent digest",
        });
        yield* seedReply({
          postId: appPostId,
          authorId: people.onAppConversation.id,
          createdAt: minutesAfterBase(10),
          text: "On the deploy thread",
        });

        const circle = yield* loadViewCircle({ connectionId, key });

        expect(Array.map(circle.recentAuthors, ({ id }) => id)).toStrictEqual([
          externalActorId,
          BRUNO_MEMBER_ID,
        ]);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is empty for a circle with nothing shared yet", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const circle = yield* loadViewCircle({ connectionId, key });

      expect(circle.recentAuthors).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
