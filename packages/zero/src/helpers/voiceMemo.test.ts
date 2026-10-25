import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedCircleVoiceMemo,
  seedPerson,
} from "#__test__/index";
import { builder } from "#builder";
import { withChatMessage } from "#helpers/circleChat";
import { voiceQueries } from "#queries/voice";

const seedSpokenMemo = Effect.gen(function* () {
  const db = yield* PrismaService;
  const memo = yield* seedCircleVoiceMemo({});
  const personId = yield* seedPerson({
    name: "Bruno St John",
    kind: "member",
    memberId: BRUNO_MEMBER_ID,
  });

  yield* db.voiceMemoSpeaker.update({
    where: { id: memo.speakerIds[0] ?? "" },
    data: { personId, resolution: "auto" },
  });
  yield* db.voiceMemoSegment.createMany({
    data: [
      {
        memoId: memo.memoId,
        seq: 1,
        speakerId: memo.speakerIds[1] ?? "",
        startMs: 4000,
        endMs: 6000,
        text: "Fine by us",
        wordCount: 3,
      },
      {
        memoId: memo.memoId,
        seq: 0,
        speakerId: memo.speakerIds[0] ?? "",
        startMs: 0,
        endMs: 3000,
        text: "The floor is forty",
        wordCount: 4,
      },
    ],
  });

  return { ...memo, personId };
});

describe("voice memo previews", () => {
  it.effect(
    "preload the memo, its speakers with member photos and its segments on the chat message",
    Effect.fn(
      function* () {
        const { memoId, commentId, personId } = yield* seedSpokenMemo;

        const [message] = yield* runZQL(
          withChatMessage({ ctx: BRUNO_CTX, teamId: ALL_HANDS_TEAM_ID })(
            builder.teamMessageBoardPostComment.where("id", "=", commentId),
          ),
        );
        const [memo] = message?.voiceMemos ?? [];

        expect(memo?.id).toBe(memoId);
        expect(memo?.status).toBe("ready");
        expect(memo?.speakers.map(({ index }) => index)).toStrictEqual([0, 1]);
        expect(memo?.speakers[0]?.person?.id).toBe(personId);
        expect(memo?.speakers[0]?.person?.member?.user?.id).toBe(BRUNO_USER_ID);
        expect(memo?.segments.map(({ seq }) => seq)).toStrictEqual([0, 1]);
        expect(memo?.topicEvents).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "relate member speakers' users in the transcript query",
    Effect.fn(
      function* () {
        const { commentId } = yield* seedSpokenMemo;

        const [memo] = yield* runZQL(
          voiceQueries.memoForMessage.fn({ args: { commentId }, ctx: FABIA_CTX }),
        );

        expect(memo?.speakers[0]?.person?.member?.user?.id).toBe(BRUNO_USER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
