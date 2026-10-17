import { describe, expect, it } from "@effect/vitest";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { teamHead, teamHeadSelect, updateTeamHead } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Schema } from "effect";
import { createAllDbsLayer, runTransaction, validParagraphContent } from "#__test__/index";
import { insertStreamEntry } from "#mutations/circleChat/surface";

const FUTURE_ENTRY_ID = createUlid(Date.UTC(2099, 0, 1));

const CtidRowsSchema = Schema.Tuple(Schema.Struct({ ctid: Schema.String }));

const headCtid = Effect.fn("test.headCtid")(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT ctid::text AS "ctid" FROM "TeamHead" WHERE "id" = ${ALL_HANDS_TEAM_ID}`,
  );

  return Schema.decodeUnknownSync(CtidRowsSchema)(rows)[0].ctid;
});

const seedPost = Effect.fn("test.seedPost")(function* () {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: validParagraphContent,
      content: validParagraphContent,
    },
  });

  return post.id;
});

const insertConversationEntry = Effect.fn("test.insertConversationEntry")(function* (
  postId: string,
) {
  const createdAt = Date.now();
  const id = createUlid(createdAt);

  yield* runTransaction(
    insertStreamEntry({ id, teamId: ALL_HANDS_TEAM_ID, kind: "conversation", postId, createdAt }),
  );

  return id;
});

describe("[zero.client] circleChat.insertStreamEntry", () => {
  it.effect(
    "moves the circle's stream head forward to a newer entry",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost();

        yield* updateTeamHead({ teamId: ALL_HANDS_TEAM_ID, data: { latestStreamEntryId: null } });

        const id = yield* insertConversationEntry(postId);
        const head = teamHead(
          yield* db.team.findUniqueOrThrow({
            where: { id: ALL_HANDS_TEAM_ID },
            select: teamHeadSelect,
          }),
        );

        expect(head.latestStreamEntryId).toBe(id);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves the circle head untouched when it is already newer",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost();

        yield* updateTeamHead({
          teamId: ALL_HANDS_TEAM_ID,
          data: { latestStreamEntryId: FUTURE_ENTRY_ID },
        });

        const before = yield* headCtid();
        const id = yield* insertConversationEntry(postId);

        expect(yield* headCtid()).toBe(before);
        expect(yield* db.circleStreamEntry.findUnique({ where: { id } })).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
