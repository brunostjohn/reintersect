import type { RequestEvidencePurgeOptions, StoryEvidenceRef } from "#stories/jobs/types";
import { createHash } from "node:crypto";
import { Array, Duration, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  PURGE_STORY_EVIDENCE_JOB,
  STORY_EVIDENCE_PURGE_CHUNK,
  STORY_PURGE_JOB_OPTIONS,
} from "#stories/jobs/contract";
import { normalizeEvidenceRefs } from "./refs.ts";

const evidenceDigest = (refs: ReadonlyArray<StoryEvidenceRef>) =>
  createHash("sha256")
    .update(
      Array.join(
        Array.map(refs, ({ kind, id }) => `${kind}:${id}`),
        "\n",
      ),
    )
    .digest("hex");

export const scheduleEvidencePurge = Effect.fn("stories.purge.schedule")(function* ({
  organizationId,
  refs,
  restartKey,
  requeue,
}: RequestEvidencePurgeOptions) {
  const schedule = yield* BackgroundJobs;

  yield* Effect.forEach(
    Array.chunksOf(normalizeEvidenceRefs(refs), STORY_EVIDENCE_PURGE_CHUNK),
    (chunk) =>
      schedule(PURGE_STORY_EVIDENCE_JOB, {
        payload: {
          organizationId,
          refs: chunk,
          ...(restartKey === undefined ? {} : { restartKey }),
          ...(requeue === undefined ? {} : { requeue: requeue.attempt }),
        },
        idempotencyKey: Array.join(
          [
            organizationId,
            evidenceDigest(chunk),
            ...Array.fromNullable(restartKey),
            ...Array.map(Array.fromNullable(requeue), ({ attempt }) => `requeue-${attempt}`),
          ],
          "-",
        ),
        ...(requeue === undefined ? {} : { delay: Duration.toMillis(requeue.delay) }),
        ...STORY_PURGE_JOB_OPTIONS,
      }),
    { discard: true },
  );
});
