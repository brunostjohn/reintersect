import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { circleChatClientMutators, commentClientMutators } from "#mutations/index";

const SENT_AT = 1_900_000_000_000;

const sendUnfiled = Effect.fn("test.sendUnfiled")(function* (createdAt: number) {
  const id = createId();
  const eventId = createUlid(createdAt);

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId,
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
    },
    ctx: BRUNO_CTX,
  });

  return { id, eventId };
});

describe("[zero.client] comment edit and delete on unfiled chat messages", () => {
  it.effect(
    "edits an unfiled message without filing it or touching its stream entry",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { id, eventId } = yield* sendUnfiled(SENT_AT);

        yield* runMutator(commentClientMutators.edit, {
          args: { id, content: textDocument("Shall we ship on Monday?") },
          ctx: BRUNO_CTX,
        });

        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });

        expect(message).toMatchObject({
          postId: null,
          filing: "pending",
          content: textDocument("Shall we ship on Monday?"),
        });
        expect(message.editedAt).not.toBeNull();
        expect(
          yield* db.circleStreamEntry.findUniqueOrThrow({ where: { id: eventId } }),
        ).toMatchObject({ messageId: id });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deletes an unfiled message with its stream entry and moves the stream head back",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const earlier = yield* sendUnfiled(SENT_AT);
        const latest = yield* sendUnfiled(SENT_AT + 1000);

        expect(
          teamHead(
            yield* db.team.findUniqueOrThrow({
              where: { id: ALL_HANDS_TEAM_ID },
              select: teamHeadSelect,
            }),
          ).latestStreamEntryId,
        ).toBe(latest.eventId);

        yield* runMutator(commentClientMutators.delete, {
          args: { id: latest.id },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: latest.id } }),
        ).toBeNull();
        expect(
          yield* db.circleStreamEntry.findUnique({ where: { id: latest.eventId } }),
        ).toBeNull();
        expect(
          teamHead(
            yield* db.team.findUniqueOrThrow({
              where: { id: ALL_HANDS_TEAM_ID },
              select: teamHeadSelect,
            }),
          ).latestStreamEntryId,
        ).toBe(earlier.eventId);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
