import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Option, Schema } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import { applyCardUpdate } from "#mutations/circleChat/cards";
import { postClientMutators } from "#mutations/index";

const WHERE_STANDS = "Shipping on Friday unless QA finds a blocker";

const OPEN_QUESTIONS = [{ messageId: "message-1", askedBy: "member-1", addressedTo: ["member-2"] }];

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const cardCtid = Effect.fn("test.cardCtid")(function* (postId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "ConversationCard" WHERE "id" = ${postId}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const postCtid = Effect.fn("test.postCtid")(function* (postId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "TeamMessageBoardPost" WHERE "id" = ${postId}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const MACHINE_TITLE = "Friday ship date";

const seedMachineTitledCard = Effect.fn("test.seedMachineTitledCard")(function* () {
  const db = yield* PrismaService;
  const postId = yield* seedCard();

  yield* db.conversationCard.update({
    where: { id: postId },
    data: { titleText: MACHINE_TITLE, titleSource: "machine" },
  });
  yield* db.teamMessageBoardPost.update({
    where: { id: postId },
    data: { aiGeneratedTitle: MACHINE_TITLE },
  });

  return postId;
});

const seedCard = Effect.fn("test.seedCard")(function* () {
  const db = yield* PrismaService;
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument("Launch plan"),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });
  yield* db.conversationCard.update({
    where: { id: postId },
    data: {
      revision: 3,
      whereStands: WHERE_STANDS,
      openQuestions: OPEN_QUESTIONS,
      engaged: false,
    },
  });

  return postId;
});

describe("[zero.client] circleChat.applyCardUpdate", () => {
  it.effect(
    "writes nothing and keeps the revision when the update changes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedCard();
        const before = yield* cardCtid(postId);

        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: {
              postId,
              revision: 4,
              whereStands: WHERE_STANDS,
              openQuestions: [
                { addressedTo: ["member-2"], askedBy: "member-1", messageId: "message-1" },
              ],
            },
          }),
        );
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(result).toStrictEqual({ applied: false, agreement: Option.none() });
        expect(yield* cardCtid(postId)).toBe(before);
        expect(card.revision).toBe(3);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes the card and bumps the revision when the line changes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedCard();

        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: { postId, revision: 4, whereStands: "Slipping to Monday" },
          }),
        );
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(result.applied).toBe(true);
        expect(card).toMatchObject({
          revision: 4,
          whereStands: "Slipping to Monday",
          openQuestions: OPEN_QUESTIONS,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes the card when only whether the line is shown changes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedCard();
        const seeded = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: { postId, revision: 4, whereStands: WHERE_STANDS, lineShown: true },
          }),
        );
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(seeded.lineShown).toBe(false);
        expect(result.applied).toBe(true);
        expect(card).toMatchObject({ revision: 4, whereStands: WHERE_STANDS, lineShown: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "still bumps the revision for an update that carries an agreement",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedCard();

        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: {
              postId,
              revision: 4,
              whereStands: WHERE_STANDS,
              agreedStatement: "Ship on Friday",
            },
          }),
        );
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(result.applied).toBe(true);
        expect(Option.isSome(result.agreement)).toBe(true);
        expect(card.revision).toBe(4);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves the post untouched when the machine title is unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedMachineTitledCard();
        const before = yield* postCtid(postId);

        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: { postId, revision: 4, titleText: MACHINE_TITLE, whereStands: "New line" },
          }),
        );
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(result.applied).toBe(true);
        expect(card).toMatchObject({ revision: 4, whereStands: "New line" });
        expect(yield* postCtid(postId)).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes the post when the machine title changes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedMachineTitledCard();

        yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: { postId, revision: 4, titleText: "Monday ship date" },
          }),
        );

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(post.aiGeneratedTitle).toBe("Monday ship date");
        expect(card.titleText).toBe("Monday ship date");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes engaged and bumps the revision when that is all the update changes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedCard();

        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: { postId, revision: 4, whereStands: WHERE_STANDS, engaged: true },
          }),
        );
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });

        expect(result.applied).toBe(true);
        expect(card).toMatchObject({ revision: 4, engaged: true, whereStands: WHERE_STANDS });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes nothing for engaged on a card that already is",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* seedCard();

        yield* db.conversationCard.update({ where: { id: postId }, data: { engaged: true } });

        const before = yield* cardCtid(postId);
        const result = yield* runTransaction(
          applyCardUpdate({
            teamId: ALL_HANDS_TEAM_ID,
            update: { postId, revision: 4, whereStands: WHERE_STANDS, engaged: true },
          }),
        );

        expect(result).toStrictEqual({ applied: false, agreement: Option.none() });
        expect(yield* cardCtid(postId)).toBe(before);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
