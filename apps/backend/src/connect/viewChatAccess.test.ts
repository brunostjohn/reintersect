import type { ConnectViewChatPage } from "@reintersect/effect/schema";
import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectLinkInvalidError, NotFoundError } from "@reintersect/effect/errors";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Exit, Layer, Option } from "effect";
import { createServerTestLayer, seedAppConversation, seedAppStream } from "#__test__/index";
import { rotateLink } from "./link";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  seedHostCircle,
  seedReintersectPeer,
} from "./testFixtures";
import { loadViewConversation } from "./view";
import { seedChatConversation, seedChatMessage, seedImportedActor } from "./viewChatFixtures";
import { loadViewChat } from "./viewChatPage";
import { loadViewCircle } from "./viewCircle";
import { loadViewConversations } from "./viewIndex";
import { loadViewReplies } from "./viewReplies";
import { minutesAfterBase, seedAgentActor, seedConnection, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const HEAD = ViewWindowRequest.Head();

const WHOLE_CIRCLE = Option.none<string>();

interface ChatLink {
  readonly connectionId: string;
  readonly key: string;
}

const chat = (link: ChatLink) =>
  loadViewChat({ ...link, request: HEAD, limit: 50, conversationId: WHOLE_CIRCLE });

const messageIds = (items: ConnectViewChatPage["items"]) =>
  Array.filterMap(items, (row) =>
    row.kind === "message" ? Option.some(row.messageId) : Option.none(),
  );

describe("connect viewer chat access", () => {
  it.effect("rejects a wrong key, an unknown connection and a rotated link", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Hello",
      });

      expect(yield* Effect.exit(chat({ connectionId, key: `${key}x` }))).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );
      expect(yield* Effect.exit(chat({ connectionId: "missing", key }))).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      expect(yield* Effect.exit(chat({ connectionId, key }))).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never shows a message from a circle the link does not belong to", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const otherCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const mine = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "In the connected circle",
      });
      const elsewhere = yield* seedChatMessage({
        teamId: otherCircleId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "In a circle that is not connected",
      });

      const page = yield* chat({ connectionId, key });

      expect(messageIds(page.items)).toStrictEqual([mine.id]);
      expect(
        yield* Effect.exit(
          loadViewChat({
            connectionId,
            key,
            request: ViewWindowRequest.Around({ id: elsewhere.id }),
            limit: 10,
            conversationId: WHOLE_CIRCLE,
          }),
        ),
      ).toMatchObject({ _tag: "Failure" });
      expect(JSON.stringify(page)).not.toContain("not connected");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("hides internal messages and messages the mirror never carries", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      yield* seedAgentActor;

      const imported = yield* seedImportedActor("Fabia (Slack import)");
      const appStreamId = yield* seedAppStream({ teamId });
      const appConversation = yield* seedAppConversation({
        teamId,
        appStreamId,
        lastAppActivityAt: minutesAfterBase(0),
      });
      const shown = yield* seedChatMessage({
        teamId,
        authorId: externalActorId,
        createdAt: minutesAfterBase(1),
        text: "From the other side",
      });

      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Internal aside",
        internal: true,
      });
      yield* seedChatMessage({
        teamId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(3),
        text: "Answer from Reintersect",
      });
      yield* seedChatMessage({
        teamId,
        authorId: imported.id,
        createdAt: minutesAfterBase(4),
        text: "Imported history",
      });
      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(5),
        text: "Filed under an app stream",
        postId: appConversation,
      });
      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(6),
        text: "Never reached the stream",
        inStream: false,
      });

      const page = yield* chat({ connectionId, key });
      const wire = JSON.stringify(page);

      expect(messageIds(page.items)).toStrictEqual([shown.id]);
      expect(wire).not.toContain("Internal aside");
      expect(wire).not.toContain("Answer from Reintersect");
      expect(wire).not.toContain("Imported history");
      expect(wire).not.toContain("Filed under an app stream");
      expect(wire).not.toContain("Never reached the stream");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows a message written before the circle was connected", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      const connection = yield* db.teamConnection.findUniqueOrThrow({
        where: { id: connectionId },
        select: { createdAt: true },
      });
      const before = yield* seedChatMessage({
        teamId,
        authorId: FABIA_MEMBER_ID,
        createdAt: new Date(connection.createdAt.getTime() - 24 * 60 * 60_000),
        text: "Written the day before the connection",
      });

      const page = yield* chat({ connectionId, key });

      expect(messageIds(page.items)).toStrictEqual([before.id]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("freezes the chat at the moment the connection ended", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, slackPeerId } = yield* seedConnection;

      const before = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Before the end",
      });

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", disconnectedAt: minutesAfterBase(2) },
      });

      const after = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Written after the channel left",
      });

      const circle = yield* loadViewCircle({ connectionId, key });
      const page = yield* chat({ connectionId, key });

      expect(circle.status).toBe("disconnected");
      expect(circle.endedAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(2)));
      expect(messageIds(page.items)).toStrictEqual([before.id]);
      expect(JSON.stringify(page)).not.toContain("Written after the channel left");
      expect(
        yield* Effect.exit(
          loadViewChat({
            connectionId,
            key,
            request: ViewWindowRequest.Around({ id: after.id }),
            limit: 10,
            conversationId: WHOLE_CIRCLE,
          }),
        ),
      ).toMatchObject({ _tag: "Failure" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("names a conversation Reintersect derived only once a visible message is in it", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;
      const link = { connectionId, key };

      const quiet = yield* seedChatConversation({
        teamId,
        title: "Hiring plan",
        createdAt: minutesAfterBase(1),
      });

      yield* seedChatMessage({
        teamId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(2),
        text: "Here is what I found",
        postId: quiet.id,
      });

      const shared = yield* seedChatConversation({
        teamId,
        title: "Launch date",
        createdAt: minutesAfterBase(3),
      });
      yield* seedChatMessage({
        teamId,
        authorId: externalActorId,
        createdAt: minutesAfterBase(4),
        text: "When do we launch?",
        postId: shared.id,
      });
      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(5),
        text: "Thursday.",
        postId: shared.id,
      });
      yield* seedChatMessage({
        teamId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(6),
        text: "Noted for the record",
        postId: shared.id,
      });

      const index = yield* loadViewConversations({ ...link, request: HEAD, limit: 10 });
      const conversation = yield* loadViewConversation({ ...link, postId: shared.id });
      const circle = yield* loadViewCircle(link);

      expect(Array.map(index.items, ({ id }) => id)).toStrictEqual([shared.id]);
      expect(index.items[0]).toMatchObject({
        title: "Launch date",
        fromChat: true,
        author: { id: externalActorId, kind: "external" },
        createdAt: DateTime.unsafeMake(minutesAfterBase(4)),
        replyCount: 1,
        lastActivityAt: DateTime.unsafeMake(minutesAfterBase(5)),
      });
      expect(JSON.stringify(index.items[0]?.preview)).toContain("When do we launch?");
      expect(conversation).toMatchObject({
        id: shared.id,
        title: "Launch date",
        fromChat: true,
        author: { id: externalActorId },
        createdAt: DateTime.unsafeMake(minutesAfterBase(4)),
        replyCount: 1,
      });
      expect(circle.conversationCount).toBe(1);
      expect(Array.map(circle.recentAuthors, ({ id }) => id)).toStrictEqual([
        BRUNO_MEMBER_ID,
        externalActorId,
      ]);
      expect(yield* Effect.exit(loadViewConversation({ ...link, postId: quiet.id }))).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The conversation is not part of this circle" })),
      );
      expect(JSON.stringify([index, conversation])).not.toContain("Hiring plan");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps unmirrored replies out of the thread of a conversation from chat", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const imported = yield* seedImportedActor("Fabia (Slack import)");
      const conversation = yield* seedChatConversation({
        teamId,
        title: "Roadmap",
        createdAt: minutesAfterBase(1),
      });

      const opening = yield* seedChatMessage({
        teamId,
        authorId: externalActorId,
        createdAt: minutesAfterBase(2),
        text: "What is next?",
        postId: conversation.id,
      });
      const mirrored = yield* seedReply({
        postId: conversation.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Billing, then search.",
      });

      yield* seedChatMessage({
        teamId,
        authorId: imported.id,
        createdAt: minutesAfterBase(4),
        text: "Imported aside",
        postId: conversation.id,
      });

      const thread = yield* loadViewReplies({
        connectionId,
        key,
        postId: conversation.id,
        request: HEAD,
        limit: 10,
      });

      expect(Array.map(thread.items, ({ id }) => id)).toStrictEqual([opening.id, mirrored.id]);
      expect(JSON.stringify(thread)).not.toContain("Imported aside");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("tells the page to show chat only for a circle that is chat", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatCircle = yield* seedConnection;
      const withWorkspace = yield* seedConnection;
      const withForum = yield* seedConnection;
      const written = yield* seedConnection;

      yield* seedReintersectPeer(withWorkspace.connectionId);
      yield* db.teamConnectionPeer.create({
        data: {
          connectionId: withForum.connectionId,
          kind: "discord",
          role: "peer",
          status: "active",
          chatChannelKind: "forum",
          displayName: "#launch-forum",
        },
      });
      yield* db.team.update({ where: { id: written.teamId }, data: { kind: "posts" } });

      const surfaceOf = (link: ChatLink) =>
        Effect.map(loadViewCircle(link), ({ surface }) => surface);

      expect(yield* surfaceOf(chatCircle)).toBe("chat");
      expect(yield* surfaceOf(withWorkspace)).toBe("chat");
      expect(yield* surfaceOf(withForum)).toBe("conversations");
      expect(yield* surfaceOf(written)).toBe("conversations");
    }).pipe(Effect.provide(TestLayer)),
  );
});
