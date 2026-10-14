import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConnectViewItemNotFoundError, NotFoundError } from "@reintersect/effect/errors";
import {
  connectConversationPath,
  connectMessagePath,
  connectViewQuoteKey,
} from "@reintersect/effect/schema";
import { Array, DateTime, Effect, Exit, Layer, Option, Record } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { seedViewCall } from "./viewCallFixtures";
import {
  seedChatConversation,
  seedChatMessage,
  seedStreamAnchor,
  seedStreamCall,
} from "./viewChatFixtures";
import { loadViewChat } from "./viewChatPage";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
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

const quoteNode = (source: object, excerpt: string) => ({
  type: "quote",
  attrs: { source, anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 } },
  content: [{ type: "paragraph", content: [{ type: "text", text: excerpt }] }],
});

const rowIds = (items: ReadonlyArray<{ readonly id: string }>) => Array.map(items, ({ id }) => id);

const cursorOf = (cursor: string | null) =>
  Effect.fromNullable(cursor).pipe(Effect.orDieWith(() => "expected a cursor"));

const chatPage = (link: ChatLink, request: ViewWindowRequest, limit: number) =>
  loadViewChat({ ...link, request, limit, conversationId: WHOLE_CIRCLE });

const seedFiveMessages = Effect.gen(function* () {
  const link = yield* seedConnection;

  const messages = yield* Effect.forEach(Array.range(1, 5), (minute) =>
    seedChatMessage({
      teamId: link.teamId,
      authorId: minute % 2 === 0 ? link.externalActorId : BRUNO_MEMBER_ID,
      createdAt: minutesAfterBase(minute),
      text: `Message ${minute}`,
    }),
  );

  return { ...link, messages };
});

describe("connect viewer chat page", () => {
  it.effect("opens on the newest messages in order and pages back to the start", () =>
    Effect.gen(function* () {
      const { connectionId, key, messages, externalActorId } = yield* seedFiveMessages;
      const link = { connectionId, key };
      const entryIds = Array.map(messages, ({ entryId }) => entryId);

      const tail = yield* chatPage(link, HEAD, 3);

      expect(rowIds(tail.items)).toStrictEqual(entryIds.slice(2));
      expect(tail.nextCursor).toBeNull();
      expect(tail.previousCursor).toBe(entryIds[2]);
      expect(tail.anchorId).toBeNull();
      expect(tail.items[2]).toMatchObject({
        kind: "message",
        messageId: messages[4]?.id,
        viewerPath: connectMessagePath({
          connectionId,
          key,
          messageId: messages[4]?.id ?? "",
        }),
        author: { id: BRUNO_MEMBER_ID, kind: "member", workspaceName: "Reintersect" },
        createdAt: DateTime.unsafeMake(minutesAfterBase(5)),
        editedAt: null,
        replyTo: null,
        conversation: null,
        gif: false,
        fileIds: [],
      });
      expect(tail.items[1]).toMatchObject({
        author: { id: externalActorId, kind: "external", workspaceName: "Rocicorp" },
      });

      const older = yield* chatPage(
        link,
        ViewWindowRequest.From({
          cursor: yield* cursorOf(tail.previousCursor),
          direction: "backward",
        }),
        3,
      );

      expect(rowIds(older.items)).toStrictEqual(entryIds.slice(0, 2));
      expect(older.previousCursor).toBeNull();
      expect(older.nextCursor).toBe(entryIds[1]);

      const newer = yield* chatPage(
        link,
        ViewWindowRequest.From({ cursor: yield* cursorOf(older.nextCursor), direction: "forward" }),
        2,
      );

      expect(rowIds(newer.items)).toStrictEqual(entryIds.slice(2, 4));
      expect(newer.nextCursor).toBe(entryIds[3]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("resolves a deep link to one message by its id and windows around it", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;
      const link = { connectionId, key };

      const say = (minute: number) =>
        seedChatMessage({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(minute),
          text: `Message ${minute}`,
        });

      yield* say(1);

      const before = yield* say(2);
      const target = yield* say(3);
      const after = yield* say(4);

      yield* say(5);

      const around = yield* chatPage(link, ViewWindowRequest.Around({ id: target.id }), 3);

      expect(around.anchorId).toBe(target.id);
      expect(rowIds(around.items)).toStrictEqual([before.entryId, target.entryId, after.entryId]);
      expect(around.previousCursor).toBe(before.entryId);
      expect(around.nextCursor).toBe(after.entryId);

      const byEntry = yield* chatPage(link, ViewWindowRequest.Around({ id: target.entryId }), 1);

      expect(rowIds(byEntry.items)).toStrictEqual([target.entryId]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("fails a deep link to a message the connection does not carry", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;
      const link = { connectionId, key };

      const internal = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Only for us",
        internal: true,
      });

      expect(
        yield* Effect.exit(chatPage(link, ViewWindowRequest.Around({ id: internal.id }), 10)),
      ).toStrictEqual(Exit.fail(new ConnectViewItemNotFoundError({ kind: "reply" })));
      expect(
        yield* Effect.exit(chatPage(link, ViewWindowRequest.Around({ id: "missing" }), 10)),
      ).toStrictEqual(Exit.fail(new ConnectViewItemNotFoundError({ kind: "reply" })));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("carries an inline reply with its target, and an edit", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const question = yield* seedChatMessage({
        teamId,
        authorId: externalActorId,
        createdAt: minutesAfterBase(1),
        text: "Can we ship on Friday?",
      });
      const hidden = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Not for the other side",
        internal: true,
      });
      const answer = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Yes, Friday works.",
        replyToMessageId: question.id,
        editedAt: minutesAfterBase(4),
      });
      const orphan = yield* seedChatMessage({
        teamId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(5),
        text: "Agreed with the note above",
        replyToMessageId: hidden.id,
      });

      const page = yield* chatPage({ connectionId, key }, HEAD, 10);

      expect(rowIds(page.items)).toStrictEqual([question.entryId, answer.entryId, orphan.entryId]);
      expect(page.items[1]).toMatchObject({
        editedAt: DateTime.unsafeMake(minutesAfterBase(4)),
        replyTo: {
          kind: "message",
          messageId: question.id,
          viewerPath: connectMessagePath({ connectionId, key, messageId: question.id }),
          author: { id: externalActorId },
          snippet: "Can we ship on Friday?",
          attachmentCount: 0,
        },
      });
      expect(page.items[2]).toMatchObject({ replyTo: { kind: "unavailable" } });
      expect(JSON.stringify(page)).not.toContain("Not for the other side");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("moves uploads out of the body into the tray and marks a lone GIF", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      const file = yield* createFileUpload({ fileName: "brief.pdf" });
      const withFile = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "",
        content: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "The brief" }] },
            { type: "file", attrs: { id: file.id, title: "brief.pdf" } },
          ],
        },
      });

      yield* db.fileUpload.update({
        where: { id: file.id },
        data: { uploadLocation: "Comment", locationId: withFile.id },
      });

      const gif = yield* seedChatMessage({
        teamId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "",
        content: {
          type: "doc",
          content: [
            {
              type: "image",
              attrs: { src: "https://media.klipy.com/party.gif", alt: "Party", title: null },
            },
          ],
        },
      });

      const page = yield* chatPage({ connectionId, key }, HEAD, 10);

      expect(rowIds(page.items)).toStrictEqual([withFile.entryId, gif.entryId]);
      expect(page.items[0]).toMatchObject({ fileIds: [file.id], gif: false });
      expect(JSON.stringify(page.items[0])).toContain("The brief");
      expect(
        JSON.stringify(
          Array.map(page.items, (row) => (row.kind === "message" ? row.content : null)),
        ),
      ).not.toContain(file.id);
      expect(Record.has(page.resources.files, file.id)).toBe(true);
      expect(page.items[1]).toMatchObject({ gif: true, fileIds: [] });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("names the conversation a message is filed in and opens it as its own page", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;
      const link = { connectionId, key };

      const loose = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Morning all",
      });
      const conversation = yield* seedChatConversation({
        teamId,
        title: "Pricing for the launch",
        createdAt: minutesAfterBase(2),
      });
      const first = yield* seedChatMessage({
        teamId,
        authorId: externalActorId,
        createdAt: minutesAfterBase(3),
        text: "What should the launch price be?",
        postId: conversation.id,
      });
      const second = yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(4),
        text: "Forty a seat.",
        postId: conversation.id,
      });
      const label = {
        id: conversation.id,
        title: "Pricing for the launch",
        viewerPath: connectConversationPath({ connectionId, key, postId: conversation.id }),
      };

      const circle = yield* chatPage(link, HEAD, 10);

      expect(rowIds(circle.items)).toStrictEqual([loose.entryId, first.entryId, second.entryId]);
      expect(circle.items[0]).toMatchObject({ conversation: null });
      expect(circle.items[1]).toMatchObject({ conversation: label });
      expect(circle.items[2]).toMatchObject({ conversation: label });

      const opened = yield* loadViewChat({
        ...link,
        request: HEAD,
        limit: 1,
        conversationId: Option.some(conversation.id),
      });

      expect(rowIds(opened.items)).toStrictEqual([first.entryId]);
      expect(opened.previousCursor).toBeNull();
      expect(opened.nextCursor).toBe(first.entryId);

      const rest = yield* loadViewChat({
        ...link,
        request: ViewWindowRequest.From({
          cursor: yield* cursorOf(opened.nextCursor),
          direction: "forward",
        }),
        limit: 5,
        conversationId: Option.some(conversation.id),
      });

      expect(rowIds(rest.items)).toStrictEqual([second.entryId]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses to open a conversation the viewer cannot see as a page", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const agentOnly = yield* seedChatConversation({
        teamId,
        title: "Internal planning",
        createdAt: minutesAfterBase(1),
      });

      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Keep this between us",
        postId: agentOnly.id,
        internal: true,
      });

      expect(
        yield* Effect.exit(
          loadViewChat({
            connectionId,
            key,
            request: HEAD,
            limit: 10,
            conversationId: Option.some(agentOnly.id),
          }),
        ),
      ).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The conversation is not part of this circle" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows a written conversation as a card in the stream with its replies counted", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(1),
      });
      const anchor = yield* seedStreamAnchor({
        teamId,
        postId: post.id,
        createdAt: minutesAfterBase(1),
      });

      yield* seedReply({
        postId: post.id,
        authorId: externalActorId,
        createdAt: minutesAfterBase(2),
        text: "Looks right to us",
      });
      yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Internal aside",
        internal: true,
      });

      const page = yield* chatPage({ connectionId, key }, HEAD, 10);

      expect(page.items).toMatchObject([
        {
          kind: "conversation",
          id: anchor.id,
          conversation: {
            id: post.id,
            title: "Launch plan",
            viewerPath: connectConversationPath({ connectionId, key, postId: post.id }),
          },
          author: { id: BRUNO_MEMBER_ID },
          excerpt: "Launch plan",
          replyCount: 1,
          lastActivityAt: DateTime.unsafeMake(minutesAfterBase(2)),
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows a call that belongs to a visible conversation and skips a cancelled one", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(0),
      });
      const held = yield* seedViewCall({
        teamId,
        postId: post.id,
        status: "ended",
        createdAt: minutesAfterBase(1),
      });
      const cancelled = yield* seedViewCall({
        teamId,
        postId: post.id,
        status: "cancelled",
        createdAt: minutesAfterBase(2),
      });
      const heldEntry = yield* seedStreamCall({
        teamId,
        callId: held.id,
        createdAt: minutesAfterBase(1),
      });

      yield* seedStreamCall({ teamId, callId: cancelled.id, createdAt: minutesAfterBase(2) });

      const page = yield* chatPage({ connectionId, key }, HEAD, 10);

      expect(page.items).toMatchObject([
        {
          kind: "call",
          id: heldEntry.id,
          callId: held.id,
          conversation: { id: post.id, title: "Weekly sync" },
        },
      ]);
      expect(Record.has(page.resources.calls, held.id)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links a quote of a chat message to that message and hides an internal one", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const quoted = yield* seedChatMessage({
        teamId,
        authorId: externalActorId,
        createdAt: minutesAfterBase(1),
        text: "Ship it on Thursday",
      });
      const internal = yield* seedChatMessage({
        teamId,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Board numbers",
        internal: true,
      });

      yield* seedChatMessage({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "",
        content: {
          type: "doc",
          content: [
            quoteNode({ kind: "reply", id: quoted.id }, "Ship it on Thursday"),
            quoteNode({ kind: "reply", id: internal.id }, "Board numbers"),
          ],
        },
      });

      const page = yield* chatPage({ connectionId, key }, HEAD, 10);

      expect(
        page.resources.quotes[connectViewQuoteKey({ kind: "reply", id: quoted.id })],
      ).toMatchObject({
        visible: true,
        sourceKind: "reply",
        viewerPath: connectMessagePath({ connectionId, key, messageId: quoted.id }),
      });
      expect(
        page.resources.quotes[connectViewQuoteKey({ kind: "reply", id: internal.id })],
      ).toBeUndefined();
      expect(JSON.stringify(page)).not.toContain("Board numbers");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("answers an empty chat with no rows and no cursors", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      const page = yield* chatPage({ connectionId, key }, HEAD, 10);

      expect(page.items).toStrictEqual([]);
      expect(page.previousCursor).toBeNull();
      expect(page.nextCursor).toBeNull();
    }).pipe(Effect.provide(TestLayer)),
  );
});
