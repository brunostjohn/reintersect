import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedCircleVoiceMemo,
  seedPerson,
  seedPersonPromise,
  seedPrivateVoiceCircle,
  seedRoomCall,
} from "#__test__/index";
import { voiceQueries } from "#queries/voice";

describe("voice.memoForMessage", () => {
  it.effect(
    "returns the memo with its speakers and segments in order",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { memoId, commentId, speakerIds } = yield* seedCircleVoiceMemo({});
        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* db.voiceMemoSpeaker.update({
          where: { id: speakerIds[1] ?? "" },
          data: { personId, resolution: "auto" },
        });
        yield* db.voiceMemoSegment.createMany({
          data: [
            {
              memoId,
              seq: 1,
              speakerId: speakerIds[1] ?? "",
              startMs: 4000,
              endMs: 6000,
              text: "Sure",
              wordCount: 1,
            },
            {
              memoId,
              seq: 0,
              speakerId: speakerIds[0] ?? "",
              startMs: 0,
              endMs: 3000,
              text: "Can you send it",
              wordCount: 4,
            },
          ],
        });

        const [memo] = yield* runZQL(
          voiceQueries.memoForMessage.fn({ args: { commentId }, ctx: FABIA_CTX }),
        );

        expect(memo?.id).toBe(memoId);
        expect(memo?.speakers.map(({ index }) => index)).toStrictEqual([0, 1]);
        expect(memo?.speakers[1]?.person?.id).toBe(personId);
        expect(memo?.segments.map(({ seq }) => seq)).toStrictEqual([0, 1]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides a memo in a circle the caller isn't in",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const { commentId } = yield* seedCircleVoiceMemo({ teamId });

        const visible = yield* runZQL(
          voiceQueries.memoForMessage.fn({ args: { commentId }, ctx: BRUNO_CTX }),
        );
        const hidden = yield* runZQL(
          voiceQueries.memoForMessage.fn({ args: { commentId }, ctx: FABIA_CTX }),
        );

        expect(visible).toHaveLength(1);
        expect(hidden).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "carries the memo's open external promises with their owner",
    Effect.fn(
      function* () {
        const { memoId, commentId } = yield* seedCircleVoiceMemo({});
        const personId = yield* seedPerson({ name: "Dana Scully" });
        const open = yield* seedPersonPromise({ personId, voiceMemoId: memoId });

        yield* seedPersonPromise({ personId, voiceMemoId: memoId, status: "kept" });

        const [memo] = yield* runZQL(
          voiceQueries.memoForMessage.fn({ args: { commentId }, ctx: FABIA_CTX }),
        );

        expect(memo?.promises.map(({ id, person }) => [id, person?.name])).toStrictEqual([
          [open, "Dana Scully"],
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("voice.unlabeledForCall", () => {
  it.effect(
    "lists the voices nobody has named yet",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { callId, voiceIds } = yield* seedRoomCall({ voices: 3 });

        yield* db.callParticipant.update({
          where: { id: voiceIds[0] ?? "" },
          data: { voiceResolution: "labeled" },
        });
        yield* db.callParticipant.update({
          where: { id: voiceIds[2] ?? "" },
          data: { voiceResolution: "unknown" },
        });

        const voices = yield* runZQL(
          voiceQueries.unlabeledForCall.fn({ args: { callId }, ctx: BRUNO_CTX }),
        );

        expect(voices.map(({ id }) => id)).toStrictEqual([voiceIds[1], voiceIds[2]]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "hides a call in a circle the caller isn't in",
    Effect.fn(
      function* () {
        const teamId = yield* seedPrivateVoiceCircle;
        const { callId } = yield* seedRoomCall({ teamId });

        const voices = yield* runZQL(
          voiceQueries.unlabeledForCall.fn({ args: { callId }, ctx: FABIA_CTX }),
        );

        expect(voices).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
