import type { SettledAskMark } from "@reintersect/chat-structuring/status";
import type {
  CardTaskKind,
  CardTaskOutcome,
  LineMark,
  TitleBaseline,
} from "#circleChat/cards/types";
import type { RouteRole } from "#circleChat/route/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Order, Schema } from "effect";

export interface CardTaskLogRow {
  readonly id: string;
  readonly teamId: string;
  readonly postId: string;
  readonly cardRevision: number;
  readonly task: CardTaskKind;
  readonly role: RouteRole;
  readonly requestKey: string;
  readonly provider: string;
  readonly pipeline: string;
  readonly model: string | null;
  readonly promptVersion: string;
  readonly rulesVersion: string;
  readonly contractVersion: string;
  readonly input: string;
  readonly firstOutput: string | null;
  readonly firstProblems: ReadonlyArray<string>;
  readonly output: string | null;
  readonly problems: ReadonlyArray<string>;
  readonly repaired: boolean;
  readonly outcome: CardTaskOutcome;
  readonly fallbackReason: string | null;
  readonly latencyMs: number | null;
  readonly costUsd: number | null;
}

export const writeCardTaskLogRows = Effect.fn("circleChat.cards.log.write")(function* (
  rows: ReadonlyArray<CardTaskLogRow>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "CardTaskLog" (
      "id", "teamId", "postId", "conversationId", "cardRevision", "task", "role", "requestKey",
      "provider", "pipeline", "model", "promptVersion", "rulesVersion", "contractVersion",
      "input", "firstOutput", "firstProblems", "output", "problems", "repaired", "outcome",
      "fallbackReason", "latencyMs", "costUsd", "createdAt"
    )
    SELECT
      entry."id", entry."teamId", entry."postId", entry."postId", entry."cardRevision",
      entry."task"::"CardTaskKind", entry."role"::"PlacementRole", entry."requestKey",
      entry."provider", entry."pipeline", entry."model", entry."promptVersion",
      entry."rulesVersion", entry."contractVersion", entry."input"::jsonb,
      entry."firstOutput"::jsonb, ARRAY(SELECT jsonb_array_elements_text(entry."firstProblems")),
      entry."output"::jsonb, ARRAY(SELECT jsonb_array_elements_text(entry."problems")),
      entry."repaired", entry."outcome"::"CardTaskOutcome", entry."fallbackReason",
      round(entry."latencyMs"), entry."costUsd", (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS entry(
      "id" text, "teamId" text, "postId" text, "cardRevision" integer, "task" text, "role" text,
      "requestKey" text, "provider" text, "pipeline" text, "model" text, "promptVersion" text,
      "rulesVersion" text, "contractVersion" text, "input" text, "firstOutput" text,
      "firstProblems" jsonb, "output" text, "problems" jsonb, "repaired" boolean,
      "outcome" text, "fallbackReason" text, "latencyMs" double precision,
      "costUsd" double precision
    )
    ON CONFLICT ("requestKey", "postId", "task", "role") DO NOTHING
  `);
});

export interface SettledCardTask {
  readonly task: CardTaskKind;
  readonly outcome: CardTaskOutcome;
}

export interface SettleCardTasksOptions {
  readonly requestKey: string;
  readonly postId: string;
  readonly outcomes: ReadonlyArray<SettledCardTask>;
}

export const settleCardTaskOutcomes = Effect.fn("circleChat.cards.log.settle")(function* ({
  requestKey,
  postId,
  outcomes,
}: SettleCardTasksOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(outcomes)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "CardTaskLog" AS l
    SET "outcome" = v.outcome::"CardTaskOutcome"
    FROM unnest(
      ${Array.map(outcomes, ({ task }) => task)}::text[],
      ${Array.map(outcomes, ({ outcome }) => outcome)}::text[]
    ) AS v(task, outcome)
    WHERE l."requestKey" = ${requestKey}
      AND l."postId" = ${postId}
      AND l."role" = 'primary'
      AND l."task"::text = v.task
      AND l."outcome" = 'logged'
  `);
});

const TitledInputSchema = Schema.Struct({
  card: Schema.Struct({ messageCount: Schema.Number }),
});

export const loadTitleBaseline = Effect.fn("circleChat.cards.log.titleBaseline")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.cardTaskLog.findFirst({
    where: { postId, task: "title", role: "primary", outcome: "applied" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, input: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ createdAt, input }) =>
    Option.map(
      Schema.decodeUnknownOption(TitledInputSchema)(input),
      ({ card }): TitleBaseline => ({ messageCount: card.messageCount, atMs: createdAt.getTime() }),
    ),
  );
});

export const SettledAskInputSchema = Schema.Struct({
  ask: Schema.Struct({
    trigger: Schema.Literal("candidate", "signal"),
    atMs: Schema.Number,
    heardThroughMs: Schema.Number,
  }),
});

export const loadLastSettledAsk = Effect.fn("circleChat.cards.log.lastSettledAsk")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.cardTaskLog.findFirst({
    where: {
      postId,
      task: "settled",
      role: "primary",
      outcome: { notIn: ["failed", "unavailable"] },
    },
    orderBy: { createdAt: "desc" },
    select: { input: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ input }) =>
    Option.map(
      Schema.decodeUnknownOption(SettledAskInputSchema)(input),
      ({ ask }): SettledAskMark => ({ atMs: ask.atMs, heardThroughMs: ask.heardThroughMs }),
    ),
  );
});

const HeardInputSchema = Schema.Struct({
  messages: Schema.Array(Schema.Struct({ createdAt: Schema.String })),
});

const heardThroughOf = (input: unknown) =>
  Option.flatMap(Schema.decodeUnknownOption(HeardInputSchema)(input), ({ messages }) =>
    Array.last(
      Array.sort(
        Array.map(messages, ({ createdAt }) => Date.parse(createdAt)),
        Order.number,
      ),
    ),
  );

export const loadLastStatusHeard = Effect.fn("circleChat.cards.log.lastStatusHeard")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.cardTaskLog.findFirst({
    where: {
      postId,
      task: "status",
      role: "primary",
      outcome: { notIn: ["failed", "unavailable"] },
    },
    orderBy: { createdAt: "desc" },
    select: { input: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ input }) => heardThroughOf(input));
});

export const loadLastLine = Effect.fn("circleChat.cards.log.lastLine")(function* (postId: string) {
  const db = yield* PrismaService;

  const row = yield* db.cardTaskLog.findFirst({
    where: { postId, task: "line", role: "primary", outcome: { in: ["applied", "logged"] } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, input: true },
  });

  return Option.flatMap(Option.fromNullable(row), ({ createdAt, input }) =>
    Option.map(
      heardThroughOf(input),
      (heardThroughMs): LineMark => ({ heardThroughMs, atMs: createdAt.getTime() }),
    ),
  );
});
