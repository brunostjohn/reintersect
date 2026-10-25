import { describe, expect, it } from "@effect/vitest";
import { normalizeEntityName } from "@reintersect/agent-memory/schema";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { normalizePersonName } from "@reintersect/effect/schema";
import { Persons, VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { Array, Effect, Layer } from "effect";
import { createServerTestLayer, MockConfigProvider, seedPerson } from "#__test__/index";

const VoiceTestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const axisEmbedding = (axis: number, lean = 0) =>
  Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => {
    if (index === axis) return Math.sqrt(1 - lean * lean);
    if (index === axis + 1) return lean;

    return 0;
  });

interface Sample {
  readonly embedding: ReadonlyArray<number>;
  readonly clipKey: string;
}

const insertSample = Effect.fn("test.insertSample")(function* (personId: string, sample: Sample) {
  const voiceprints = yield* Voiceprints;

  return yield* voiceprints.insert({
    organizationId: REINTERSECT_ORG_ID,
    personId,
    model: "wespeaker",
    modelVersion: "1",
    embedding: sample.embedding,
    speechMs: 4000,
    channel: "room",
    source: "meeting",
    clipKey: sample.clipKey,
    clipStartMs: 0,
    clipEndMs: 4000,
    quality: 0.9,
  });
});

describe("person naming", () => {
  it.each([
    "  Ada Lovelace ",
    "“Dana Scully”",
    "Fox Mulder's",
    "José  Ñúñez",
    "Dr. O'Brien (Acme)",
    "名前 テスト",
    `${"a".repeat(130)}`,
  ])("folds %j exactly like the memory entity names", (name) => {
    expect(normalizePersonName(name)).toBe(normalizeEntityName(name));
  });
});

describe("Persons", () => {
  it.effect(
    "claims a live external with the member's email as the member's person",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const persons = yield* Persons;

        const user = yield* db.user.findUniqueOrThrow({ where: { id: BRUNO_USER_ID } });
        const externalId = yield* seedPerson({ name: "B", email: user.email.toLowerCase() });

        const person = yield* persons.ensureMemberPerson(BRUNO_MEMBER_ID);

        expect(person).toMatchObject({ id: externalId, kind: "member", memberId: BRUNO_MEMBER_ID });
        expect((yield* persons.ensureMemberPerson(BRUNO_MEMBER_ID)).id).toBe(externalId);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "returns the live person when an email belongs to a merged duplicate",
    Effect.fn(
      function* () {
        const persons = yield* Persons;
        const rootId = yield* seedPerson({ name: "Dana Scully" });

        yield* seedPerson({ name: "Dana", email: "dana@acme.com", mergedIntoId: rootId });

        const person = yield* persons.upsertByEmail({
          organizationId: REINTERSECT_ORG_ID,
          email: " Dana@Acme.com ",
          name: "Dana",
        });
        const created = yield* persons.upsertByEmail({
          organizationId: REINTERSECT_ORG_ID,
          email: "fox@fbi.gov",
          name: "Fox Mulder",
        });

        expect(person.id).toBe(rootId);
        expect(created).toMatchObject({
          kind: "external",
          email: "fox@fbi.gov",
          domain: "fbi.gov",
        });
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "suggests a merge for a voice that sounds like someone else's",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const persons = yield* Persons;

        const dana = yield* seedPerson({ name: "Dana Scully" });
        const sameVoice = yield* seedPerson({ name: "Unknown caller" });
        const otherVoice = yield* seedPerson({ name: "Walter Skinner" });

        yield* insertSample(dana, { embedding: axisEmbedding(10), clipKey: "a.wav" });
        yield* insertSample(sameVoice, { embedding: axisEmbedding(10, 0.2), clipKey: "b.wav" });
        yield* insertSample(otherVoice, { embedding: axisEmbedding(40), clipKey: "c.wav" });

        const suggested = yield* persons.suggestMerges(dana);
        const stored = yield* db.personMergeSuggestion.findMany({ select: { reason: true } });

        expect(suggested.map(({ personId, reason }) => [personId, reason])).toStrictEqual([
          [sameVoice, "voice"],
        ]);
        expect(stored).toStrictEqual([{ reason: "voice" }]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("Voiceprints", () => {
  it.effect(
    "reads back what it stored and ranks the closest voice first",
    Effect.fn(
      function* () {
        const voiceprints = yield* Voiceprints;
        const dana = yield* seedPerson({ name: "Dana Scully" });
        const fox = yield* seedPerson({ name: "Fox Mulder" });

        yield* insertSample(dana, { embedding: axisEmbedding(1), clipKey: "dana.wav" });
        yield* insertSample(fox, { embedding: axisEmbedding(2), clipKey: "fox.wav" });

        const candidates = yield* voiceprints.loadCandidates({
          organizationId: REINTERSECT_ORG_ID,
          personIds: [dana],
          model: "wespeaker",
          modelVersion: "1",
        });
        const matches = yield* voiceprints.searchWorkspace({
          organizationId: REINTERSECT_ORG_ID,
          embedding: axisEmbedding(2),
          model: "wespeaker",
          modelVersion: "1",
          limit: 2,
        });

        expect(candidates).toHaveLength(1);
        expect(candidates[0]?.samples[0]?.embedding).toStrictEqual(axisEmbedding(1));
        expect(matches.map(({ personId }) => personId)).toStrictEqual([fox, dana]);
        expect(matches[0]?.similarity).toBeCloseTo(1, 5);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "evicts the most redundant samples past the per-channel cap",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const voiceprints = yield* Voiceprints;

        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* Effect.forEach(Array.range(0, 10), (axis) =>
          insertSample(personId, { embedding: axisEmbedding(axis * 2), clipKey: `${axis}.wav` }),
        );
        yield* insertSample(personId, { embedding: axisEmbedding(0, 0.05), clipKey: "dup.wav" });

        const evicted = yield* voiceprints.enforceCaps({
          personId,
          model: "wespeaker",
          modelVersion: "1",
        });

        expect(evicted).toBe(2);
        expect(yield* db.voiceprint.count({ where: { personId } })).toBe(10);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
