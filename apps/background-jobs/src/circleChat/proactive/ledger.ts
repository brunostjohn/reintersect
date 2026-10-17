import type { ProactiveCall, ProactiveLogVerdict, SpokenEntry } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { ProactiveCaseSchema } from "@reintersect/effect/schema/circleChat";
import { Array, Duration, Effect, HashSet, Option, Schema } from "effect";
import { PROACTIVE_CASE_COOLDOWN, PROACTIVE_MODES } from "./config.ts";

export const ProactiveLogOutputSchema = Schema.Struct({
  proactiveCase: ProactiveCaseSchema,
  verdict: Schema.Literal("posted", "would_speak", "silent", "rate_limited", "failed"),
  mode: Schema.Literal(...PROACTIVE_MODES),
  reason: Schema.optional(Schema.String),
  keys: Schema.Array(Schema.String),
  text: Schema.optional(Schema.String),
  citations: Schema.optional(Schema.Array(Schema.String)),
  decisionId: Schema.optional(Schema.String),
  relatedPostId: Schema.optional(Schema.String),
  proactiveId: Schema.optional(Schema.String),
  answer: Schema.optional(Schema.Unknown),
});

export type ProactiveLogOutput = typeof ProactiveLogOutputSchema.Type;

const SPOKEN_VERDICTS: ReadonlyArray<ProactiveLogVerdict> = ["posted", "would_speak"];

export const isSpoken = (verdict: ProactiveLogVerdict) => Array.contains(SPOKEN_VERDICTS, verdict);

const PROACTIVE_LOG = { task: "proactive", role: "primary" } as const;

export interface LoadCircleLedgerOptions {
  readonly teamId: string;
  readonly nowMs: number;
}

export const loadCircleLedger = Effect.fn("circleChat.proactive.ledger")(function* ({
  teamId,
  nowMs,
}: LoadCircleLedgerOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.cardTaskLog.findMany({
    where: {
      teamId,
      ...PROACTIVE_LOG,
      postId: { not: null },
      createdAt: { gt: new Date(nowMs - Duration.toMillis(PROACTIVE_CASE_COOLDOWN)) },
    },
    select: { postId: true, createdAt: true, output: true },
  });

  return Array.filterMap(rows, ({ postId, createdAt, output }) =>
    Option.zipWith(
      Option.fromNullable(postId),
      Schema.decodeUnknownOption(ProactiveLogOutputSchema)(output).pipe(
        Option.filter(({ verdict }) => isSpoken(verdict)),
      ),
      (livePostId, { proactiveCase }): SpokenEntry => ({
        proactiveCase,
        postId: livePostId,
        atMs: createdAt.getTime(),
      }),
    ),
  );
});

export const loadSpokenKeys = Effect.fn("circleChat.proactive.spokenKeys")(function* (
  keys: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const found = yield* Effect.forEach(Array.dedupe(keys), (key) =>
    db.cardTaskLog
      .findFirst({
        where: {
          ...PROACTIVE_LOG,
          AND: [
            { output: { path: ["keys"], array_contains: [key] } },
            {
              OR: Array.map(SPOKEN_VERDICTS, (verdict) => ({
                output: { path: ["verdict"], equals: verdict },
              })),
            },
          ],
        },
        select: { id: true },
      })
      .pipe(Effect.map((row) => Option.liftPredicate(key, () => row !== null))),
  );

  return HashSet.fromIterable(Array.getSomes(found));
});

export interface ProactiveLogRow {
  readonly teamId: string;
  readonly postId: string;
  readonly cardRevision: number;
  readonly requestKey: string;
  readonly call: ProactiveCall;
  readonly input: unknown;
  readonly output: ProactiveLogOutput;
  readonly outcome: "applied" | "logged" | "failed" | "unavailable";
  readonly atMs: number;
}

export const writeProactiveLog = Effect.fn("circleChat.proactive.log")(function* (
  row: ProactiveLogRow,
) {
  const db = yield* PrismaService;

  const { call } = row;
  const input = JSON.stringify(row.input);
  const output = JSON.stringify(
    yield* Schema.encode(ProactiveLogOutputSchema)(row.output).pipe(Effect.orDie),
  );

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "CardTaskLog" (
      "id", "teamId", "postId", "conversationId", "cardRevision", "task", "role", "requestKey",
      "provider", "pipeline", "model", "promptVersion", "contractVersion", "input", "output",
      "outcome", "fallbackReason", "latencyMs", "costUsd", "createdAt"
    )
    VALUES (
      ${createId()}, ${row.teamId}, ${row.postId}, ${row.postId}, ${row.cardRevision},
      'proactive'::"CardTaskKind", 'primary'::"PlacementRole", ${row.requestKey},
      ${call.provider}, ${call.pipeline}, ${Option.getOrNull(call.model)}, ${call.promptVersion},
      ${STRUCTURING_CONTRACT_VERSION}, ${input}::jsonb, ${output}::jsonb,
      ${row.outcome}::"CardTaskOutcome", ${Option.getOrNull(call.fallbackReason)},
      ${Option.getOrNull(Option.map(call.latencyMs, Math.round))}, ${Option.getOrNull(call.costUsd)},
      ${new Date(row.atMs)}
    )
    ON CONFLICT ("requestKey", "postId", "task", "role") DO UPDATE SET
      "cardRevision" = EXCLUDED."cardRevision",
      "provider" = EXCLUDED."provider",
      "pipeline" = EXCLUDED."pipeline",
      "model" = EXCLUDED."model",
      "promptVersion" = EXCLUDED."promptVersion",
      "input" = EXCLUDED."input",
      "output" = EXCLUDED."output",
      "outcome" = EXCLUDED."outcome",
      "fallbackReason" = EXCLUDED."fallbackReason",
      "latencyMs" = EXCLUDED."latencyMs",
      "costUsd" = EXCLUDED."costUsd",
      "createdAt" = EXCLUDED."createdAt"
  `);
});
