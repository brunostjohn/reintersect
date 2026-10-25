import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { PosthogTest, S3Test, S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer, seedPerson } from "@reintersect/zero/test";
import { Array, Cause, Effect, Layer, Logger, Option } from "effect";
import { ForgetVoice } from "./forgetVoice";

const TestLayer = Voiceprints.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(S3TestLayer, createAllDbsLayer({ seed: true }))),
);

const enroll = Effect.fn("test.enroll")(function* (personId: string) {
  const voiceprints = yield* Voiceprints;

  yield* voiceprints.insert({
    organizationId: REINTERSECT_ORG_ID,
    personId,
    model: "wespeaker",
    modelVersion: "1",
    embedding: Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === 0 ? 1 : 0)),
    speechMs: 4000,
    channel: "memo",
    source: "memo",
    clipKey: `voice/clips/${personId}.wav`,
    clipStartMs: 0,
    clipEndMs: 4000,
    quality: 0.9,
  });
});

const forgottenEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map(Array.filter(({ event }) => event === "voice_forgotten")),
);

describe("ForgetVoice", () => {
  it.effect(
    "deletes the person's voiceprints and clips, then records who asked",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Test;

      const personId = yield* seedPerson({
        name: "Bruno St John",
        kind: "member",
        memberId: BRUNO_MEMBER_ID,
      });

      yield* enroll(personId);
      yield* ForgetVoice.run(
        { personId, requestedByMemberId: BRUNO_MEMBER_ID, scope: "self" },
        Option.none(),
      );

      const [event, ...rest] = yield* forgottenEvents;

      expect(yield* db.voiceprint.count({ where: { personId } })).toBe(0);
      expect(yield* db.person.findUnique({ where: { id: personId } })).not.toBeNull();
      expect(yield* s3.getDeletedFiles).toContainEqual(
        expect.objectContaining({ key: `voice/clips/${personId}.wav` }),
      );
      expect(rest).toStrictEqual([]);
      expect(event).toMatchObject({
        distinctId: BRUNO_USER_ID,
        properties: expect.objectContaining({ scope: "self" }),
      });
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "succeeds on a retry after the voice is already gone",
    Effect.fn(function* () {
      const personId = yield* seedPerson({ name: "Dana Scully" });

      yield* ForgetVoice.run(
        { personId, requestedByMemberId: BRUNO_MEMBER_ID, scope: "other" },
        Option.none(),
      );

      expect((yield* forgottenEvents).map(({ properties }) => properties?.scope)).toStrictEqual([
        "other",
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect("logs the voice it gave up forgetting by id", () => {
    const logs: unknown[] = [];
    const collect = Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    });
    const payload = {
      personId: "person-forgotten",
      requestedByMemberId: BRUNO_MEMBER_ID,
      scope: "self" as const,
    };

    return Effect.gen(function* () {
      yield* Option.getOrThrow(Option.fromNullable(ForgetVoice.onFinalFailure))(
        payload,
        Cause.die("boom"),
      );

      expect(logs).toEqual([{ level: "ERROR", message: ["Gave up forgetting a voice", payload] }]);
    }).pipe(
      Effect.provide(Logger.replace(Logger.defaultLogger, collect)),
      Effect.provide(TestLayer),
    );
  });
});
