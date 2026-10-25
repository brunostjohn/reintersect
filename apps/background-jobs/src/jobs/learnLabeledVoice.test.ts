import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Persons, VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer, seedCircleVoiceMemo, seedPerson } from "@reintersect/zero/test";
import { Array, Cause, Effect, Layer, Logger, Option } from "effect";
import { LearnLabeledVoice } from "./learnLabeledVoice";

const TestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(Layer.mergeAll(S3TestLayer, createAllDbsLayer({ seed: true }))),
);

const seedLabeledSpeaker = Effect.fn("test.seedLabeledSpeaker")(function* (personId: string) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
  const speakerId = speakerIds[0] ?? "";

  yield* db.voiceMemoSpeaker.update({
    where: { id: speakerId },
    data: { personId, resolution: "labeled" },
  });
  yield* Effect.forEach(
    [0, 1],
    (axis) =>
      voiceprints.insertSpeakerClip({
        organizationId: REINTERSECT_ORG_ID,
        owner: { memoSpeakerId: speakerId },
        clipKey: `voice/clips/${REINTERSECT_ORG_ID}/memo-${speakerId}-${axis}.wav`,
        startMs: axis * 5000,
        endMs: axis * 5000 + 4000,
        speechMs: 3500,
        model: "wespeaker",
        modelVersion: "1",
        embedding: Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === axis ? 1 : 0)),
      }),
    { discard: true },
  );

  return { memoId, speakerId };
});

const learn = (personId: string, speakerId: string) =>
  LearnLabeledVoice.run(
    { organizationId: REINTERSECT_ORG_ID, personId, owner: { memoSpeakerId: speakerId } },
    Option.none(),
  );

describe("LearnLabeledVoice", () => {
  it.effect(
    "learns the labeled voice for the person it was named after",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const personId = yield* seedPerson({ name: "Dana Scully" });
      const { memoId, speakerId } = yield* seedLabeledSpeaker(personId);

      yield* learn(personId, speakerId);

      expect(
        yield* db.voiceprint.findMany({
          where: { personId },
          select: { source: true, channel: true, voiceMemoId: true },
        }),
      ).toStrictEqual([
        { source: "label", channel: "memo", voiceMemoId: memoId },
        { source: "label", channel: "memo", voiceMemoId: memoId },
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "skips a label a newer relabel replaced",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const wrong = yield* seedPerson({ name: "Walter Skinner" });
      const right = yield* seedPerson({ name: "Dana Scully" });
      const { speakerId } = yield* seedLabeledSpeaker(right);

      yield* learn(wrong, speakerId);

      expect(yield* db.voiceprint.count({ where: { personId: wrong } })).toBe(0);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "learns for the surviving person when the labeled one was merged",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const root = yield* seedPerson({ name: "Dana Scully" });
      const merged = yield* seedPerson({ name: "Dana S", mergedIntoId: root });
      const { speakerId } = yield* seedLabeledSpeaker(merged);

      yield* learn(merged, speakerId);

      expect(yield* db.voiceprint.count({ where: { personId: root } })).toBe(2);
      expect(yield* db.voiceprint.count({ where: { personId: merged } })).toBe(0);
    }, Effect.provide(TestLayer)),
  );

  it.effect("logs the label it gave up learning by id", () => {
    const logs: unknown[] = [];
    const collect = Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    });

    return Effect.gen(function* () {
      yield* Option.getOrThrow(Option.fromNullable(LearnLabeledVoice.onFinalFailure))(
        {
          organizationId: REINTERSECT_ORG_ID,
          personId: "person-labeled",
          owner: { memoSpeakerId: "memo-speaker-1" },
        },
        Cause.die("boom"),
      );

      expect(logs).toEqual([
        {
          level: "ERROR",
          message: [
            "Gave up learning a labeled voice",
            {
              organizationId: REINTERSECT_ORG_ID,
              personId: "person-labeled",
              memoSpeakerId: "memo-speaker-1",
            },
          ],
        },
      ]);
    }).pipe(
      Effect.provide(Logger.replace(Logger.defaultLogger, collect)),
      Effect.provide(TestLayer),
    );
  });
});
