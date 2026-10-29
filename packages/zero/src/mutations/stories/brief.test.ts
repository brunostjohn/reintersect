import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runTransaction } from "#__test__/index";
import { storyBriefClientMutators } from "#mutations/stories/brief";

const requestBrief = (ctx: typeof BRUNO_CTX) =>
  runTransaction(storyBriefClientMutators.requestBrief.effect({ args: {}, ctx })).pipe(Effect.exit);

const seedBrief = (ctx: typeof BRUNO_CTX) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberStoryBrief.create({
      data: {
        organizationId: ctx.orgId,
        memberId: ctx.memberId,
        signatureKey: "brief-request",
        windowEndedAt: new Date("2026-10-25T04:05:00.000Z"),
        status: "ready",
        sentences: [],
      },
    }),
  );

describe("[zero.client] stories.requestBrief", () => {
  it.effect(
    "asks for a brief only while the reader has none, even one that said nothing",
    () =>
      Effect.gen(function* () {
        expect(yield* requestBrief(BRUNO_CTX)).toStrictEqual(Exit.succeed({ requested: true }));

        yield* seedBrief(BRUNO_CTX);

        expect(yield* requestBrief(BRUNO_CTX)).toStrictEqual(Exit.succeed({ requested: false }));
        expect(yield* requestBrief(FABIA_CTX)).toStrictEqual(Exit.succeed({ requested: true }));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
