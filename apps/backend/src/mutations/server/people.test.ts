import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Persons, Voiceprints } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Layer } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
  seedPerson,
} from "#__test__/index";
import { peopleServerMutators } from "#mutations/server/people";

const VoiceTestLayer = Persons.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Voiceprints.DefaultWithoutDependencies),
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const scheduledJobs = (jobId: string) =>
  Effect.flatMap(BackgroundJobsTest, (scheduled) => scheduled.getScheduledJobs).pipe(
    Effect.map(Array.filter((job) => job.jobId === jobId)),
  );

const mergedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map(Array.filter((captured) => captured.event === "person_merged")),
);

describe("[zero.server] people.merge", () => {
  it.effect(
    "tombstones the duplicate and queues the durable merge with the suggestion's reason",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const sourceId = yield* seedPerson({ id: "person-a-source", name: "Dana S" });
        const targetId = yield* seedPerson({ id: "person-b-target", name: "Dana Scully" });

        yield* db.personMergeSuggestion.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            personAId: sourceId,
            personBId: targetId,
            reason: "voice",
            score: 0.71,
          },
        });
        yield* runMutator(peopleServerMutators.merge, {
          args: { sourceId, targetId },
          ctx: BRUNO_CTX,
        });

        const source = yield* db.person.findUniqueOrThrow({ where: { id: sourceId } });

        expect(source.mergedIntoId).toBe(targetId);
        expect(yield* scheduledJobs("merge-persons")).toEqual([
          expect.objectContaining({
            payload: {
              organizationId: REINTERSECT_ORG_ID,
              sourceId,
              targetId,
              mergedById: BRUNO_CTX.memberId,
            },
            idempotencyKey: `merge:${sourceId}:${targetId}`,
            options: { attempts: 5, backoff: { type: "exponential", delay: 2000, jitter: 0.2 } },
          }),
        ]);
        expect((yield* mergedEvents).map(({ properties }) => properties)).toMatchObject([
          { reason: "voice" },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "records a merge nobody suggested as manual",
    Effect.fn(
      function* () {
        const sourceId = yield* seedPerson({ name: "Fox" });
        const targetId = yield* seedPerson({ name: "Fox Mulder" });

        yield* runMutator(peopleServerMutators.merge, {
          args: { sourceId, targetId },
          ctx: FABIA_CTX,
        });

        expect((yield* mergedEvents).map(({ properties }) => properties)).toMatchObject([
          { reason: "manual" },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] people.forgetVoice", () => {
  it.effect(
    "queues forgetting an external's voice on someone else's behalf",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({ name: "Dana Scully" });

        yield* runMutator(peopleServerMutators.forgetVoice, {
          args: { personId },
          ctx: BRUNO_CTX,
        });

        const [job, ...rest] = yield* scheduledJobs("forget-voice");

        expect(rest).toStrictEqual([]);
        expect(job).toMatchObject({
          payload: { personId, requestedByMemberId: BRUNO_CTX.memberId, scope: "other" },
          options: { attempts: 5 },
        });
        expect(job?.idempotencyKey).toMatch(
          new RegExp(`^forget:${personId}:[0-9A-HJKMNP-TV-Z]{26}$`),
        );
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "marks forgetting your own voice as self",
    Effect.fn(
      function* () {
        const personId = yield* seedPerson({
          name: "Bruno St John",
          kind: "member",
          memberId: BRUNO_CTX.memberId,
        });

        yield* runMutator(peopleServerMutators.forgetVoice, {
          args: { personId },
          ctx: BRUNO_CTX,
        });

        expect(yield* scheduledJobs("forget-voice")).toEqual([
          expect.objectContaining({
            payload: expect.objectContaining({ personId, scope: "self" }),
          }),
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] people.createExternal", () => {
  it.effect(
    "suggests merging a namesake already in the workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const namesake = yield* seedPerson({ name: "Dana Scully" });
        const id = createId();

        yield* runMutator(peopleServerMutators.createExternal, {
          args: { id, name: "Dana Scully" },
          ctx: BRUNO_CTX,
        });

        const suggestions = yield* db.personMergeSuggestion.findMany({
          select: { personAId: true, personBId: true, reason: true },
        });

        expect(suggestions).toStrictEqual([
          {
            personAId: id < namesake ? id : namesake,
            personBId: id < namesake ? namesake : id,
            reason: "name",
          },
        ]);
      },
      Effect.provide(VoiceTestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
