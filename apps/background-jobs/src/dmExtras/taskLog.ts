import type { DmTaskLogOutcome } from "@reintersect/database/generatedClient";
import type { DmTaskResult, RunDmTaskOptions } from "./task.ts";
import type { DmTaskContext, DmTaskScopeIds, DmTaskSubject } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Cause, Effect, Option, Schema } from "effect";
import { runDmTask } from "./task.ts";

export const UNSCOPED_DM_TASK: DmTaskScopeIds = {
  pairMemberAId: null,
  pairMemberBId: null,
  pairStateRevision: null,
  teamId: null,
  callId: null,
  promiseId: null,
  aliases: {},
};

const NO_PROVIDER = "none";

const ConfidenceSchema = Schema.Struct({ confidence: Schema.Number });

interface DmTaskAttemptFields {
  readonly provider: string;
  readonly model: string | null;
  readonly reasoning: string | null;
  readonly firstOutput: unknown;
  readonly firstProblems: ReadonlyArray<string>;
  readonly output: unknown;
  readonly problems: ReadonlyArray<string>;
  readonly repaired: boolean;
  readonly outcome: DmTaskLogOutcome;
  readonly fallbackReason: string | null;
  readonly latencyMs: number | null;
  readonly costUsd: number | null;
}

const attemptFields = <A>(result: DmTaskResult<A>): DmTaskAttemptFields => ({
  provider: result.route.provider,
  model: result.route.model,
  reasoning: result.route.reasoning,
  firstOutput: Option.getOrNull(result.first),
  firstProblems: result.firstProblems,
  output: Option.getOrNull(result.last),
  problems: result.problems,
  repaired: result.repaired,
  outcome: Option.isSome(result.answer) ? "logged" : "repairFailed",
  fallbackReason: Option.getOrNull(result.fallbackReason),
  latencyMs: Math.round(result.latencyMs),
  costUsd: Option.getOrNull(result.costUsd),
});

const FAILED: DmTaskAttemptFields = {
  provider: NO_PROVIDER,
  model: null,
  reasoning: null,
  firstOutput: null,
  firstProblems: [],
  output: null,
  problems: [],
  repaired: false,
  outcome: "failed",
  fallbackReason: null,
  latencyMs: null,
  costUsd: null,
};

const jsonOrNull = (value: unknown) => (value === null ? null : JSON.stringify(value));

const textArray = (values: ReadonlyArray<string>) =>
  Prisma.sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))`;

interface DmTaskRow {
  readonly id: string;
  readonly context: DmTaskContext;
  readonly requestKey: string;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly subject: DmTaskSubject;
  readonly fields: DmTaskAttemptFields;
}

const rowOf = <A, I extends Record<string, unknown>>(
  id: string,
  { spec, context, requestKey, subject }: RunLoggedDmTaskOptions<A, I>,
  fields: DmTaskAttemptFields,
): DmTaskRow => ({
  id,
  context,
  requestKey,
  promptName: spec.promptName,
  promptVersion: spec.promptVersion,
  subject,
  fields,
});

const writeDmTaskRow = Effect.fn("dmExtras.taskLog.write")(function* ({
  id,
  context,
  requestKey,
  promptName,
  promptVersion,
  subject,
  fields,
}: DmTaskRow) {
  const db = yield* PrismaService;

  const confidence = Option.getOrNull(
    Option.map(
      Schema.decodeUnknownOption(ConfidenceSchema)(fields.output),
      (answer) => answer.confidence,
    ),
  );

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "DmTaskLog" (
      "id", "organizationId", "task", "source", "pass", "requestKey", "pairMemberAId",
      "pairMemberBId", "pairStateRevision", "teamId", "callId", "promiseId", "messageIds",
      "aliases", "provider", "model", "reasoning", "promptName", "promptVersion",
      "contractVersion", "privacy", "input", "firstOutput", "firstProblems", "output",
      "problems", "repaired", "outcome", "confidence", "fallbackReason", "latencyMs", "costUsd",
      "createdAt"
    )
    VALUES (
      ${id}, ${context.organizationId}, ${context.task}, ${context.scope}::"MemberPromiseSource",
      ${context.pass}, ${requestKey}, ${subject.pairMemberAId}, ${subject.pairMemberBId},
      ${subject.pairStateRevision}::integer, ${subject.teamId}, ${subject.callId},
      ${subject.promiseId}, ${textArray(subject.messageIds)},
      ${JSON.stringify(subject.aliases)}::jsonb, ${fields.provider}, ${fields.model},
      ${fields.reasoning}, ${promptName}, ${promptVersion},
      ${STRUCTURING_CONTRACT_VERSION}, ${context.privacy}, ${JSON.stringify(subject.input)}::jsonb,
      ${jsonOrNull(fields.firstOutput)}::jsonb, ${textArray(fields.firstProblems)},
      ${jsonOrNull(fields.output)}::jsonb, ${textArray(fields.problems)}, ${fields.repaired},
      ${fields.outcome}::"DmTaskLogOutcome", ${confidence}::double precision,
      ${fields.fallbackReason}, ${fields.latencyMs}::integer, ${fields.costUsd}::double precision,
      (now() AT TIME ZONE 'UTC')
    )
  `);
});

export interface RunLoggedDmTaskOptions<A, I extends Record<string, unknown>>
  extends RunDmTaskOptions<A, I> {
  readonly subject: DmTaskSubject;
}

export interface LoggedDmTask<A> {
  readonly logId: string;
  readonly result: DmTaskResult<A>;
}

export const runLoggedDmTask = <A, I extends Record<string, unknown>>(
  options: RunLoggedDmTaskOptions<A, I>,
) =>
  Effect.gen(function* () {
    const id = createId();

    const result = yield* runDmTask(options).pipe(
      Effect.onError(() =>
        writeDmTaskRow(rowOf(id, options, FAILED)).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Couldn't log a failed DM task", {
              requestKey: options.requestKey,
              cause: Cause.pretty(cause),
            }),
          ),
        ),
      ),
    );

    yield* writeDmTaskRow(rowOf(id, options, attemptFields(result)));

    return { logId: id, result } satisfies LoggedDmTask<A>;
  });

export interface SettleDmTaskOptions {
  readonly logId: string;
  readonly outcome: DmTaskLogOutcome;
  readonly decision: unknown;
}

export const settleDmTask = Effect.fn("dmExtras.taskLog.settle")(function* ({
  logId,
  outcome,
  decision,
}: SettleDmTaskOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "DmTaskLog"
    SET "outcome" = ${outcome}::"DmTaskLogOutcome",
      "decision" = ${JSON.stringify(decision)}::jsonb,
      "settledAt" = (now() AT TIME ZONE 'UTC')
    WHERE "id" = ${logId} AND "outcome" = 'logged'
  `);
});
