import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { S3Service, VOICE_EMBEDDING_DIMS, Voiceprints } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { ForgetRemovedMemberVoice } from "./forgetRemovedMemberVoice";

const deletedKeys: string[] = [];

const S3TestLayer = Layer.succeed(S3Service, {
  deleteFiles: ({ keys }: { readonly keys: ReadonlyArray<string> }) =>
    Effect.sync(() => {
      deletedKeys.push(...keys);
    }),
} as never);

const TestLayer = Voiceprints.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(S3TestLayer),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const unitEmbedding = Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === 0 ? 1 : 0));

const seedEnrolledMember = Effect.gen(function* () {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const person = yield* db.person.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "member",
      memberId: BRUNO_MEMBER_ID,
      name: "Bruno St John",
      normalizedName: "bruno st john",
    },
  });

  yield* voiceprints.insert({
    organizationId: REINTERSECT_ORG_ID,
    personId: person.id,
    model: "wespeaker",
    modelVersion: "1",
    embedding: unitEmbedding,
    speechMs: 4000,
    channel: "memo",
    source: "memo",
    clipKey: "voice/clips/bruno.wav",
    clipStartMs: 0,
    clipEndMs: 4000,
    quality: 0.9,
  });

  return person.id;
});

const run = ForgetRemovedMemberVoice.run({ memberId: BRUNO_MEMBER_ID }, Option.none());

describe("ForgetRemovedMemberVoice", () => {
  it.effect("deletes a removed member's voiceprints and keeps their person", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const personId = yield* seedEnrolledMember;

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });
      yield* run;

      expect(yield* db.voiceprint.count({ where: { personId } })).toBe(0);
      expect(yield* db.person.findUnique({ where: { id: personId } })).toMatchObject({
        memberId: BRUNO_MEMBER_ID,
        kind: "member",
      });
      expect(deletedKeys).toContain("voice/clips/bruno.wav");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves an active member's voiceprints alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const personId = yield* seedEnrolledMember;

      yield* run;

      expect(yield* db.voiceprint.count({ where: { personId } })).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );
});
