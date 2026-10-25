import type { MergePersonsResult } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { Persons } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { MergePersonsDefinition } from "#jobDefinitions/mergePersons";
import {
  REATTRIBUTE_VOICE_SESSION_JOB_OPTIONS,
  reattributeVoiceSessionKey,
} from "#jobDefinitions/reattributeVoiceSession";
import { implementJob } from "#lib/jobs/index";

const scheduleMergedReattributions = Effect.fn("voice.scheduleMergedReattributions")(function* ({
  affectedCallIds,
  affectedMemoIds,
}: MergePersonsResult) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const calls = yield* db.call.findMany({
    where: { id: { in: [...affectedCallIds] } },
    select: { id: true, speakerRevision: true },
  });
  const memos = yield* db.voiceMemo.findMany({
    where: { id: { in: [...affectedMemoIds] } },
    select: { id: true, speakerRevision: true },
  });
  const revisions = [
    ...Array.map(calls, (call) => ({ kind: "call" as const, ...call })),
    ...Array.map(memos, (memo) => ({ kind: "memo" as const, ...memo })),
  ];

  yield* Effect.annotateCurrentSpan({ "voice.reattributions": revisions.length });
  yield* Effect.forEach(
    revisions,
    (revision) =>
      schedule("reattribute-voice-session", {
        payload: revision,
        idempotencyKey: reattributeVoiceSessionKey(revision),
        ...REATTRIBUTE_VOICE_SESSION_JOB_OPTIONS,
      }),
    { discard: true },
  );
});

export const MergePersons = implementJob(MergePersonsDefinition, {
  run: Effect.fn("jobs.mergePersons")(function* (payload) {
    const persons = yield* Persons;

    const merged = yield* persons.merge(payload);

    yield* scheduleMergedReattributions(merged);
    yield* persons.suggestMerges(merged.rootId);
  }),
  onFinalFailure: ({ organizationId, sourceId, targetId, mergedById }) =>
    Effect.logError("Gave up merging two people", {
      organizationId,
      sourceId,
      targetId,
      mergedById,
    }),
});
