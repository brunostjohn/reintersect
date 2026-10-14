import type { ReferenceContextOutcome } from "#referenceContext/pipeline";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option } from "effect";

export interface RecordReferenceContextRunOptions {
  readonly referenceContextId: string;
  readonly organizationId: string;
  readonly promptVersion: string;
  readonly recordRevision: string;
  readonly inputMessageIds: ReadonlyArray<string>;
  readonly outcome: ReferenceContextOutcome;
}

export const recordReferenceContextRun = Effect.fn("referenceContext.recordRun")(function* ({
  referenceContextId,
  organizationId,
  promptVersion,
  recordRevision,
  inputMessageIds,
  outcome,
}: RecordReferenceContextRunOptions) {
  const db = yield* PrismaService;

  yield* Effect.transposeMapOption(Option.fromNullable(outcome.prompt), (prompt) =>
    db.$executeRaw(Prisma.sql`
      INSERT INTO "ReferenceContextRun" (
        "id", "referenceContextId", "organizationId", "status", "reason", "model",
        "promptVersion", "recordRevision", "input", "output", "inputMessageIds", "latencyMs",
        "costUsd", "createdAt"
      )
      VALUES (
        ${createId()}, ${referenceContextId}, ${organizationId},
        ${outcome.status}::"ReferenceContextStatus", ${outcome.reason}::"ReferenceContextReason",
        ${outcome.model}, ${promptVersion}, ${recordRevision}, ${JSON.stringify(prompt)}::jsonb,
        ${outcome.wire === null ? null : JSON.stringify(outcome.wire)}::jsonb,
        ${[...inputMessageIds]}::text[], round(${outcome.latencyMs}::double precision),
        ${outcome.costUsd}, (now() AT TIME ZONE 'UTC')
      )
    `),
  );
});
