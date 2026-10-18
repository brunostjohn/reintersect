import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  getQuoteSources,
  makeVideoQuoteNode,
  type QuoteSource,
  quoteNode,
} from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { messageServerMutators } from "#mutations/server/message";
import { seedDmCallLine } from "#routes/calls/callTestFixtures";

const BRUNO_CTX = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const FABIA_CTX = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const unreadableCall = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a call you can read",
});

const quoteDocument = (...quotes: readonly JSONContent[]) => ({
  type: "doc",
  content: [...quotes],
});

const seedPairLine = () => seedDmCallLine({ callerId: BRUNO_MEMBER_ID, calleeId: FABIA_MEMBER_ID });

interface SendOptions {
  readonly id: string;
  readonly content: JSONContent;
  readonly toMemberId: string;
  readonly ctx: typeof BRUNO_CTX;
}

const send = ({ id, content, toMemberId, ctx }: SendOptions) =>
  runMutator(messageServerMutators.create, {
    args: {
      id,
      content,
      toMemberId,
      createdAt: Date.now(),
      conversationId: createId(),
      reverseConversationId: createId(),
    },
    ctx,
  });

describe("[zero.server] message.create with a quote of a 1:1 call", () => {
  it.effect(
    "lets either person put a line of their call on the record in their DM",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { callId, quote } = yield* seedPairLine();
        const fromBruno = createId();
        const fromFabia = createId();

        yield* send({
          id: fromBruno,
          content: quoteDocument(quote),
          toMemberId: FABIA_MEMBER_ID,
          ctx: BRUNO_CTX,
        });
        yield* send({
          id: fromFabia,
          content: quoteDocument(quote),
          toMemberId: BRUNO_MEMBER_ID,
          ctx: FABIA_CTX,
        });

        const stored = yield* db.memberChatMessage.findMany({
          where: { id: { in: [fromBruno, fromFabia] } },
          select: { content: true },
        });
        const events = yield* posthog.getCapturedEvents;

        expect(stored.map(({ content }) => content)).toEqual([
          quoteDocument(quote),
          quoteDocument(quote),
        ]);
        expect(events).toEqual(
          expect.arrayContaining(
            [fromBruno, fromFabia].map((messageId) =>
              expect.objectContaining({
                event: "call_quote_posted",
                properties: expect.objectContaining({
                  call_id: callId,
                  destination: "dm",
                  source: "transcript",
                  turn_count: 1,
                  participant_kind: "member",
                  $insert_id: `quote-${messageId}-0`,
                }),
              }),
            ),
          ),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses the same quote in any other DM and stores nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { quote } = yield* seedPairLine();
        const toOutsider = createId();
        const fromOutsider = createId();

        const sentOut = yield* send({
          id: toOutsider,
          content: quoteDocument(quote),
          toMemberId: AUSTIN_MEMBER_ID,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const sentIn = yield* send({
          id: fromOutsider,
          content: quoteDocument(quote),
          toMemberId: FABIA_MEMBER_ID,
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(sentOut, Exit.fail(unreadableCall))).toBe(true);
        expect(Equal.equals(sentIn, Exit.fail(unreadableCall))).toBe(true);
        expect(
          yield* db.memberChatMessage.count({ where: { id: { in: [toOutsider, fromOutsider] } } }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses the same quote in a circle conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { quote } = yield* seedPairLine();
        const id = createId();
        const now = Date.now();

        const result = yield* runMutator(commentServerMutators.create, {
          args: {
            id,
            postId: testPostId(0),
            content: quoteDocument(quote),
            createdAt: now,
            eventId: createUlid(now),
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableCall))).toBe(true);
        expect(yield* db.teamMessageBoardPostComment.findUnique({ where: { id } })).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] message.edit with a quote of a 1:1 call", () => {
  it.effect(
    "keeps the quote a message already holds and refuses one from another pair's call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { quote } = yield* seedPairLine();
        const foreign = yield* seedDmCallLine({
          callerId: FABIA_MEMBER_ID,
          calleeId: AUSTIN_MEMBER_ID,
        });
        const id = createId();
        const note = { type: "paragraph", content: [{ type: "text", text: "For the record." }] };

        yield* send({
          id,
          content: quoteDocument(quote),
          toMemberId: FABIA_MEMBER_ID,
          ctx: BRUNO_CTX,
        });
        yield* runMutator(messageServerMutators.edit, {
          args: { id, content: quoteDocument(quote, note) },
          ctx: BRUNO_CTX,
        });

        const refused = yield* runMutator(messageServerMutators.edit, {
          args: { id, content: quoteDocument(quote, foreign.quote) },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id },
          select: { content: true },
        });

        expect(Equal.equals(refused, Exit.fail(unreadableCall))).toBe(true);
        expect(stored.content).toEqual(quoteDocument(quote, note));
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const invalidContent = (message: string) =>
  new InvalidArgumentException({ argumentName: "content", message });

const unreadableConversation = invalidContent("Quotes must reference a conversation you can read");

const changedWords = invalidContent("The quoted text has changed. Select it again.");

const unreadableVideo = invalidContent("Quotes must reference a moment in a video you can read");

const unmatchedVideo = invalidContent("Quoted text must match the transcript at that moment");

const SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] }],
};

const BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "The quick ",
  suffix: " jumps\n",
  start: 10,
};

const CUE_TEXT = "We lose most people on the second screen.";

const OWN_WORDS = { type: "paragraph", content: [{ type: "text", text: "Agreed" }] };

const quoting = (source: QuoteSource, quotedText: string) =>
  quoteDocument(
    quoteNode({
      source,
      anchor: BROWN_FOX_ANCHOR,
      content: [{ type: "paragraph", content: [{ type: "text", text: quotedText }] }],
    }),
    OWN_WORDS,
  );

const quotingVideo = (fileUploadId: string, text: string) =>
  quoteDocument(
    makeVideoQuoteNode({ assetId: fileUploadId, timeMs: 42_000, label: "Demo", text }),
    OWN_WORDS,
  );

const seedPostBody = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.update({ where: { id: postId }, data: { content: SOURCE_BODY } }),
  );

interface SeedInPostOptions {
  readonly postId: string;
  readonly memberId: string;
}

const seedReply = ({ postId, memberId }: SeedInPostOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: { id: createId(), postId, content: SOURCE_BODY, authorId: memberId },
    }),
  );

const seedVideo = Effect.fn("test.seedVideo")(function* ({ postId, memberId }: SeedInPostOptions) {
  const db = yield* PrismaService;

  const fileUploadId = createId();

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId,
      bucket: "mux",
      objectUrl: "mux/demo.mp4",
      status: "Uploaded",
      uploadLocation: "Post",
      locationId: postId,
    },
  });
  yield* db.videoAsset.create({
    data: { fileUploadId, orgId: REINTERSECT_ORG_ID, durationMs: 60_000, status: "Ready" },
  });
  yield* db.videoAssetTranscriptCue.create({
    data: { fileUploadId, seq: 0, startMs: 41_500, endMs: 44_000, text: CUE_TEXT },
  });

  return fileUploadId;
});

type Attempt = Omit<SendOptions, "id">;

const storedSources = Effect.fn("test.storedSources")(function* (attempt: Attempt) {
  const db = yield* PrismaService;

  const id = createId();

  yield* send({ id, ...attempt });

  const stored = yield* db.memberChatMessage.findUniqueOrThrow({
    where: { id },
    select: { content: true },
  });

  return getQuoteSources(stored.content as JSONContent);
});

const refusal = Effect.fn("test.refusal")(function* (attempt: Attempt) {
  const db = yield* PrismaService;

  const id = createId();
  const result = yield* send({ id, ...attempt }).pipe(Effect.exit);

  return { result, stored: yield* db.memberChatMessage.findUnique({ where: { id } }) };
});

const BRUNO_TO_FABIA = { toMemberId: FABIA_MEMBER_ID, ctx: BRUNO_CTX };

const FABIA_TO_BRUNO = { toMemberId: BRUNO_MEMBER_ID, ctx: FABIA_CTX };

describe("[zero.server] message.create with a quote from a circle", () => {
  it.effect(
    "stores a post quote both people can read and refuses made-up words",
    Effect.fn(
      function* () {
        const source = { kind: "post", id: ALL_HANDS_DISCUSSION_POST_ID } as const;

        yield* seedPostBody(source.id);

        const sources = yield* storedSources({
          ...BRUNO_TO_FABIA,
          content: quoting(source, "brown fox"),
        });
        const forged = yield* refusal({
          ...BRUNO_TO_FABIA,
          content: quoting(source, "brown wolf"),
        });

        expect(sources).toEqual([source]);
        expect(Equal.equals(forged.result, Exit.fail(changedWords))).toBe(true);
        expect(forged.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stores a text snapshot the recipient cannot read but refuses an unreadable sender source",
    Effect.fn(
      function* () {
        const source = { kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID } as const;
        const content = quoting(source, "brown fox");

        yield* seedPostBody(FABIA_ONLY_MENTION_VISUAL_POST_ID);

        const sources = yield* storedSources({ ...FABIA_TO_BRUNO, content });
        const toReader = yield* refusal({ ...BRUNO_TO_FABIA, content });

        expect(sources).toEqual([source]);
        expect(Equal.equals(toReader.result, Exit.fail(unreadableConversation))).toBe(true);
        expect(toReader.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stores a reply quote both people can read and refuses made-up words",
    Effect.fn(
      function* () {
        const reply = yield* seedReply({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          memberId: BRUNO_MEMBER_ID,
        });
        const source = { kind: "reply", id: reply.id } as const;

        const sources = yield* storedSources({
          ...FABIA_TO_BRUNO,
          content: quoting(source, "brown fox"),
        });
        const forged = yield* refusal({
          ...FABIA_TO_BRUNO,
          content: quoting(source, "brown wolf"),
        });

        expect(sources).toEqual([source]);
        expect(Equal.equals(forged.result, Exit.fail(changedWords))).toBe(true);
        expect(forged.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stores a reply text snapshot without granting the recipient access to the source",
    Effect.fn(
      function* () {
        const reply = yield* seedReply({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          memberId: FABIA_MEMBER_ID,
        });

        const source = { kind: "reply", id: reply.id } as const;
        const content = quoting(source, "brown fox");
        const sources = yield* storedSources({
          ...FABIA_TO_BRUNO,
          content,
        });
        const unreadable = yield* refusal({ ...BRUNO_TO_FABIA, content });
        const forged = yield* refusal({
          ...FABIA_TO_BRUNO,
          content: quoting(source, "brown wolf"),
        });

        expect(sources).toEqual([source]);
        expect(Equal.equals(unreadable.result, Exit.fail(unreadableConversation))).toBe(true);
        expect(unreadable.stored).toBeNull();
        expect(Equal.equals(forged.result, Exit.fail(changedWords))).toBe(true);
        expect(forged.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stores an unfiled chat quote when only the sender can read its circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const message = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId: FABIA_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
            content: SOURCE_BODY,
          },
        });
        const source = { kind: "reply", id: message.id } as const;
        const content = quoting(source, "brown fox");

        const sources = yield* storedSources({ ...FABIA_TO_BRUNO, content });
        const unreadable = yield* refusal({ ...BRUNO_TO_FABIA, content });

        expect(message.postId).toBeNull();
        expect(sources).toEqual([source]);
        expect(Equal.equals(unreadable.result, Exit.fail(unreadableConversation))).toBe(true);
        expect(unreadable.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "stores a video quote both people can read and refuses made-up words",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedVideo({
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          memberId: BRUNO_MEMBER_ID,
        });

        const sources = yield* storedSources({
          ...BRUNO_TO_FABIA,
          content: quotingVideo(fileUploadId, CUE_TEXT),
        });
        const forged = yield* refusal({
          ...BRUNO_TO_FABIA,
          content: quotingVideo(fileUploadId, "Everyone loves the second screen."),
        });

        expect(sources).toEqual([
          { kind: "video", id: fileUploadId, timeMs: 42_000, label: "Demo" },
        ]);
        expect(Equal.equals(forged.result, Exit.fail(unmatchedVideo))).toBe(true);
        expect(forged.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a video quote the other person cannot read",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedVideo({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          memberId: FABIA_MEMBER_ID,
        });

        const { result, stored } = yield* refusal({
          ...FABIA_TO_BRUNO,
          content: quotingVideo(fileUploadId, CUE_TEXT),
        });

        expect(Equal.equals(result, Exit.fail(unreadableVideo))).toBe(true);
        expect(stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a call chat quote and a call summary quote, which belong to a circle",
    Effect.fn(
      function* () {
        const place = { postId: createId(), teamSlug: "all-hands" };

        const chat = yield* refusal({
          ...BRUNO_TO_FABIA,
          content: quoting(
            {
              kind: "callMessage",
              id: createId(),
              callId: createId(),
              ...place,
              authorName: "Fabia",
              sentAt: 1_790_000_000_000,
            },
            "brown fox",
          ),
        });
        const summary = yield* refusal({
          ...BRUNO_TO_FABIA,
          content: quoting(
            { kind: "callSummary", id: createId(), ...place, target: { _tag: "overview" } },
            "brown fox",
          ),
        });

        expect(Equal.equals(chat.result, Exit.fail(unreadableCall))).toBe(true);
        expect(Equal.equals(summary.result, Exit.fail(unreadableCall))).toBe(true);
        expect(chat.stored).toBeNull();
        expect(summary.stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a quote whose attributes do not decode",
    Effect.fn(
      function* () {
        const { result, stored } = yield* refusal({
          ...BRUNO_TO_FABIA,
          content: quoteDocument(
            {
              type: "quote",
              attrs: { source: { kind: "decision", id: createId() }, anchor: BROWN_FOX_ANCHOR },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Made up" }] }],
            },
            OWN_WORDS,
          ),
        });

        expect(
          Equal.equals(result, Exit.fail(invalidContent("Quote attributes are invalid"))),
        ).toBe(true);
        expect(stored).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
