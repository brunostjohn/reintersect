import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Persons, VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { VOICE_CAPS } from "@reintersect/voice";
import {
  createAllDbsLayer,
  seedCircleVoiceMemo,
  seedExternalWait,
  seedPerson,
  seedRoomCall,
} from "@reintersect/zero/test";
import { Array, Cause, Effect, Layer, Logger, Option, Order } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { MergePersons } from "./mergePersons";

const TestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(
    Layer.mergeAll(S3TestLayer, BackgroundJobsTestLayer, createAllDbsLayer({ seed: true })),
  ),
);

const merge = (sourceId: string, targetId: string) =>
  MergePersons.run(
    { organizationId: REINTERSECT_ORG_ID, sourceId, targetId, mergedById: null },
    Option.none(),
  );

const reattributionKeys = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map((jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === "reattribute-voice-session"),
      ({ idempotencyKey }) => idempotencyKey,
    ),
  ),
);

const byId = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const insertVoiceprint = Effect.fn("test.insertVoiceprint")(function* (
  personId: string,
  axis: number,
) {
  const voiceprints = yield* Voiceprints;

  return yield* voiceprints.insert({
    organizationId: REINTERSECT_ORG_ID,
    personId,
    model: "wespeaker",
    modelVersion: "1",
    embedding: Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === axis ? 1 : 0)),
    speechMs: 4000,
    channel: "room",
    source: "meeting",
    clipKey: `voice/clips/${personId}-${axis}.wav`,
    clipStartMs: 0,
    clipEndMs: 4000,
    quality: 0.9,
  });
});

const seedChain = Effect.gen(function* () {
  const db = yield* PrismaService;

  const c = yield* seedPerson({ name: "Dana Scully" });
  const b = yield* seedPerson({ name: "Dana S", mergedIntoId: c });
  const a = yield* seedPerson({ name: "D Scully", mergedIntoId: b });
  const { callId, voiceIds } = yield* seedRoomCall({});
  const { memoId, speakerIds } = yield* seedCircleVoiceMemo({});
  const { waitId } = yield* seedExternalWait({ personId: a });
  const voiceId = voiceIds[0] ?? "";
  const speakerId = speakerIds[0] ?? "";

  yield* db.callParticipant.update({
    where: { id: voiceId },
    data: { personId: a, voiceResolution: "labeled" },
  });
  yield* db.voiceMemoSpeaker.update({ where: { id: speakerId }, data: { personId: b } });
  yield* insertVoiceprint(a, 0);

  return { a, b, c, callId, memoId, voiceId, speakerId, waitId };
});

const expectConverged = Effect.fn("test.expectConverged")(function* (
  chain: Effect.Effect.Success<typeof seedChain>,
) {
  const db = yield* PrismaService;

  const persons = yield* db.person.findMany({
    where: { id: { in: [chain.a, chain.b, chain.c] } },
    select: { id: true, mergedIntoId: true },
    orderBy: { id: "asc" },
  });
  const voice = yield* db.callParticipant.findUniqueOrThrow({ where: { id: chain.voiceId } });
  const speaker = yield* db.voiceMemoSpeaker.findUniqueOrThrow({
    where: { id: chain.speakerId },
  });
  const wait = yield* db.conversationExternalWait.findUniqueOrThrow({
    where: { id: chain.waitId },
  });

  expect(persons).toStrictEqual(
    Array.sort(
      [
        { id: chain.a, mergedIntoId: chain.c },
        { id: chain.b, mergedIntoId: chain.c },
        { id: chain.c, mergedIntoId: null },
      ],
      byId,
    ),
  );
  expect([voice.personId, speaker.personId, wait.personId]).toStrictEqual([
    chain.c,
    chain.c,
    chain.c,
  ]);
  expect(yield* db.voiceprint.count({ where: { personId: chain.c } })).toBe(1);
});

describe("MergePersons", () => {
  it.effect(
    "converges on the root when A→B runs before B→C",
    Effect.fn(function* () {
      const chain = yield* seedChain;

      yield* merge(chain.a, chain.b);
      yield* merge(chain.b, chain.c);
      yield* expectConverged(chain);

      expect(yield* reattributionKeys).toStrictEqual([
        `call:${chain.callId}:1`,
        `memo:${chain.memoId}:1`,
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "follows the target's chain when B→C already ran before A→B",
    Effect.fn(function* () {
      const chain = yield* seedChain;

      yield* merge(chain.b, chain.c);
      yield* merge(chain.a, chain.b);
      yield* expectConverged(chain);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "treats a repeated merge that already landed as done",
    Effect.fn(function* () {
      const chain = yield* seedChain;

      yield* merge(chain.a, chain.b);
      yield* merge(chain.b, chain.c);

      const before = yield* reattributionKeys;

      yield* merge(chain.a, chain.b);
      yield* merge(chain.c, chain.a);
      yield* expectConverged(chain);

      expect(yield* reattributionKeys).toStrictEqual(before);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "gives accepted room voices the member of the person they were merged into",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const member = yield* seedPerson({
        name: "Fabia",
        kind: "member",
        memberId: FABIA_MEMBER_ID,
      });
      const external = yield* seedPerson({ name: "Fabia Guest", mergedIntoId: member });
      const { voiceIds } = yield* seedRoomCall({});
      const [accepted = "", pending = ""] = voiceIds;

      yield* db.callParticipant.update({
        where: { id: accepted },
        data: { personId: external, voiceResolution: "auto" },
      });
      yield* db.callParticipant.update({
        where: { id: pending },
        data: { personId: external, voiceResolution: "pending" },
      });
      yield* merge(external, member);

      const voices = yield* db.callParticipant.findMany({
        where: { id: { in: [accepted, pending] } },
        select: { id: true, personId: true, memberId: true },
      });

      expect(Array.findFirst(voices, ({ id }) => id === accepted)).toStrictEqual(
        Option.some({ id: accepted, personId: member, memberId: FABIA_MEMBER_ID }),
      );
      expect(Array.findFirst(voices, ({ id }) => id === pending)).toStrictEqual(
        Option.some({ id: pending, personId: member, memberId: null }),
      );
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "keeps the merged person's voiceprints within the caps",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const target = yield* seedPerson({ name: "Dana Scully" });
      const source = yield* seedPerson({ name: "Dana S", mergedIntoId: target });

      yield* Effect.forEach(Array.range(0, 7), (axis) => insertVoiceprint(target, axis), {
        discard: true,
      });
      yield* Effect.forEach(Array.range(8, 15), (axis) => insertVoiceprint(source, axis), {
        discard: true,
      });
      yield* merge(source, target);

      expect(yield* db.voiceprint.count({ where: { personId: target } })).toBe(
        VOICE_CAPS.perChannel,
      );
    }, Effect.provide(TestLayer)),
  );

  it.effect("logs the people it gave up merging by id", () => {
    const logs: unknown[] = [];
    const collect = Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    });
    const payload = {
      organizationId: REINTERSECT_ORG_ID,
      sourceId: "person-source",
      targetId: "person-target",
      mergedById: FABIA_MEMBER_ID,
    };

    return Effect.gen(function* () {
      yield* Option.getOrThrow(Option.fromNullable(MergePersons.onFinalFailure))(
        payload,
        Cause.die("boom"),
      );

      expect(logs).toEqual([{ level: "ERROR", message: ["Gave up merging two people", payload] }]);
    }).pipe(
      Effect.provide(Logger.replace(Logger.defaultLogger, collect)),
      Effect.provide(TestLayer),
    );
  });
});
