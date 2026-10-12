import type { QuoteCallMessageSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PosthogTest } from "@reintersect/effect/test";
import { getQuoteSources, quoteNode } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { type Context, Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { commentServerMutators } from "#mutations/server/comment";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { seedCall } from "#routes/calls/callTestFixtures";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const SENT_AT = new Date(1_790_000_000_000);

const MESSAGE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "So no launch yet" }] }],
};

const NO_LAUNCH_ANCHOR = { exact: "no launch", prefix: "So ", suffix: " yet", start: 3 };

type ZeroTransaction = Context.Tag.Service<TransactionService>;

const PRISMA_ONLY_TRANSACTION: ZeroTransaction = {
  location: "server",
  clientID: "call-message-quote-validation-test",
  mutationID: 0,
  reason: "authoritative",
  mutate: {} as ZeroTransaction["mutate"],
  run: () => Effect.die(new Error("Call message quotes validate through Prisma only")),
  lockForUpdate: () => Effect.die(new Error("Call message quotes validate through Prisma only")),
};

interface SeedChatMessageOptions {
  readonly postId?: string;
  readonly teamId?: string;
}

const seedChatMessage = Effect.fn("test.seedChatMessage")(function* (
  options: SeedChatMessageOptions = {},
) {
  const db = yield* PrismaService;

  const call = yield* seedCall({ callId: createId(), status: "live", ...options });
  const team = yield* db.team.findUniqueOrThrow({
    where: { id: call.teamId },
    select: { slug: true },
  });
  const author = yield* db.callParticipant.create({
    data: {
      callId: call.id,
      kind: "guest",
      identity: `guest:${createId()}`,
      guestName: "Grace Hopper",
    },
  });
  const message = yield* db.callChatMessage.create({
    data: {
      callId: call.id,
      participantId: author.id,
      body: JSON.stringify(MESSAGE_BODY),
      createdAt: SENT_AT,
    },
  });

  const source: QuoteCallMessageSource = {
    kind: "callMessage",
    id: message.id,
    callId: call.id,
    postId: call.postId,
    teamSlug: team.slug,
    authorName: "Grace Hopper",
    sentAt: SENT_AT.getTime(),
  };

  return source;
});

const quotingDocument = (source: QuoteCallMessageSource, quotedText = "no launch") => ({
  type: "doc",
  content: [
    quoteNode({
      source,
      anchor: NO_LAUNCH_ANCHOR,
      content: [{ type: "paragraph", content: [{ type: "text", text: quotedText }] }],
    }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const validate = (source: QuoteCallMessageSource, quotedText?: string) =>
  validateQuotes({ content: quotingDocument(source, quotedText), ctx: BRUNO_CTX }).pipe(
    Effect.provideService(TransactionService, PRISMA_ONLY_TRANSACTION),
  );

const invalidContent = (message: string) =>
  new InvalidArgumentException({ argumentName: "content", message });

const unreadable = invalidContent("Quotes must reference a call chat message you can read");
const changedMessage = invalidContent("The quoted message has changed. Select it again.");
const changedText = invalidContent("The quoted text has changed. Select it again.");

describe("validateQuotes with call message quotes", () => {
  it.effect(
    "accepts words from a readable call chat message, ignoring case and spacing",
    Effect.fn(
      function* () {
        const source = yield* seedChatMessage();

        const result = yield* validate(source, "  NO   launch ");

        expect(result).toEqual({
          count: 1,
          callQuotes: [{ source: "chat", callId: source.callId }],
          content: {
            type: "doc",
            content: [
              quoteNode({
                source,
                anchor: { ...NO_LAUNCH_ANCHOR, suffix: " yet\n" },
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "  NO   launch " }] },
                ],
              }),
              { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
            ],
          },
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses words the message does not contain at the anchor",
    Effect.fn(
      function* () {
        const source = yield* seedChatMessage();

        const result = yield* validate(source, "launch now").pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedText))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a message outside the quoted call, conversation or circle slug",
    Effect.fn(
      function* () {
        const source = yield* seedChatMessage();
        const other = yield* seedChatMessage();

        const results = yield* Effect.all([
          validate({ ...source, callId: other.callId }).pipe(Effect.exit),
          validate({ ...source, postId: other.postId }).pipe(Effect.exit),
          validate({ ...source, teamSlug: `${source.teamSlug}-renamed` }).pipe(Effect.exit),
        ]);

        for (const result of results) {
          expect(Equal.equals(result, Exit.fail(unreadable))).toBe(true);
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a message from a call in a circle the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          select: { id: true, teamId: true },
        });
        const source = yield* seedChatMessage({ postId: post.id, teamId: post.teamId });

        const result = yield* validate(source).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadable))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a source whose author or send time does not match the message",
    Effect.fn(
      function* () {
        const source = yield* seedChatMessage();

        const results = yield* Effect.all([
          validate({ ...source, authorName: "Ada Lovelace" }).pipe(Effect.exit),
          validate({ ...source, sentAt: source.sentAt + 1 }).pipe(Effect.exit),
        ]);

        for (const result of results) {
          expect(Equal.equals(result, Exit.fail(changedMessage))).toBe(true);
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const replyQuoting = (source: QuoteCallMessageSource, id: string) => {
  const now = Date.now();

  return commentServerMutators.create.effect({
    args: {
      id,
      postId: source.postId,
      content: quotingDocument(source),
      createdAt: now,
      eventId: createUlid(now),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });
};

describe("[zero.server] comment with a call message quote", () => {
  it.effect(
    "writes a reply that quotes a message from the conversation's call chat",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const source = yield* seedChatMessage();
        const id = createId();

        yield* runInServerTransaction(replyQuoting(source, id));

        const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id },
          select: { postId: true, content: true },
        });

        expect(reply.postId).toBe(source.postId);
        expect(getQuoteSources(reply.content as JSONContent)).toEqual([source]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures call_quote_posted from the chat, without turns, once the reply is written",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const source = yield* seedChatMessage();
        const id = createId();

        yield* runInServerTransaction(replyQuoting(source, id));

        const posted = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "call_quote_posted",
        );

        expect(posted).toHaveLength(1);
        expect(posted[0]?.properties).toMatchObject({
          call_id: source.callId,
          destination: "conversation",
          source: "chat",
          participant_kind: "member",
          $insert_id: `quote-${id}-0`,
        });
        expect(posted[0]?.properties).not.toHaveProperty("turn_count");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a reply quoting a message whose author no longer matches",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const source = yield* seedChatMessage();
        const id = createId();

        const result = yield* runInServerTransaction(
          replyQuoting({ ...source, authorName: "Ada Lovelace" }, id),
        ).pipe(Effect.exit);
        const written = yield* db.teamMessageBoardPostComment.count({ where: { id } });

        expect(Equal.equals(result, Exit.fail(changedMessage))).toBe(true);
        expect(written).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
