import type { ConversationCard } from "@reintersect/chat-structuring/contract";
import type { CircleTaskKind, CircleTaskLogOutcome } from "@reintersect/database/generatedClient";
import type { CircleTaskResult } from "#circleChat/circleTask";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";

const FRONTIER_PIPELINE = "frontier";

export interface CircleTaskSubject {
  readonly teamId: string;
  readonly task: CircleTaskKind;
  readonly pass: string;
  readonly requestKey: string;
  readonly day: string | null;
  readonly promptName: string;
  readonly promptVersion: string;
  readonly privacy: boolean;
  readonly postIds: ReadonlyArray<string>;
  readonly messageIds: ReadonlyArray<string>;
  readonly aliases: unknown;
  readonly input: unknown;
}

interface CircleTaskFields {
  readonly provider: string;
  readonly model: string | null;
  readonly reasoning: string | null;
  readonly firstOutput: unknown;
  readonly firstProblems: ReadonlyArray<string>;
  readonly output: unknown;
  readonly problems: ReadonlyArray<string>;
  readonly repaired: boolean;
  readonly outcome: CircleTaskLogOutcome;
  readonly fallbackReason: string | null;
  readonly latencyMs: number | null;
  readonly costUsd: number | null;
}

const circleTaskFields = (result: CircleTaskResult<unknown>): CircleTaskFields => ({
  provider: result.route.provider,
  model: result.route.model,
  reasoning: result.route.reasoning,
  firstOutput: Option.getOrNull(result.first),
  firstProblems: result.firstProblems,
  output: Option.getOrNull(result.answer),
  problems: result.problems,
  repaired: result.repaired,
  outcome: Option.isSome(result.answer) ? "logged" : "failed",
  fallbackReason: Option.getOrNull(result.fallbackReason),
  latencyMs: Math.round(result.latencyMs),
  costUsd: Option.getOrNull(result.costUsd),
});

const jsonOrNull = (value: unknown) => (value === null ? null : JSON.stringify(value));

const textArray = (values: ReadonlyArray<string>) =>
  Prisma.sql`ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(values)}::jsonb))`;

export interface WriteCircleTaskLogOptions {
  readonly subject: CircleTaskSubject;
  readonly result: CircleTaskResult<unknown>;
  readonly reviewed: Option.Option<unknown>;
}

export const writeCircleTaskLog = Effect.fn("circleChat.circleTaskLog.write")(function* ({
  subject,
  result,
  reviewed,
}: WriteCircleTaskLogOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const fields = circleTaskFields(result);

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "CircleTaskLog" (
      "id", "teamId", "task", "role", "pass", "requestKey", "day", "provider", "pipeline",
      "model", "reasoning", "promptName", "promptVersion", "rulesVersion", "contractVersion",
      "privacy", "postIds", "messageIds", "aliases", "input", "firstOutput", "firstProblems",
      "output", "problems", "repaired", "reviewed", "outcome", "fallbackReason", "latencyMs",
      "costUsd", "createdAt"
    )
    VALUES (
      ${id}, ${subject.teamId}, ${subject.task}::"CircleTaskKind", 'primary'::"PlacementRole",
      ${subject.pass}, ${subject.requestKey}, ${subject.day}, ${fields.provider},
      ${FRONTIER_PIPELINE}, ${fields.model}, ${fields.reasoning}, ${subject.promptName},
      ${subject.promptVersion}, ${RULES_VERSION}, ${STRUCTURING_CONTRACT_VERSION},
      ${subject.privacy}, ${textArray(subject.postIds)}, ${textArray(subject.messageIds)},
      ${jsonOrNull(subject.aliases)}::jsonb, ${JSON.stringify(subject.input)}::jsonb,
      ${jsonOrNull(fields.firstOutput)}::jsonb, ${textArray(fields.firstProblems)},
      ${jsonOrNull(fields.output)}::jsonb, ${textArray(fields.problems)}, ${fields.repaired},
      ${jsonOrNull(Option.getOrNull(reviewed))}::jsonb,
      ${fields.outcome}::"CircleTaskLogOutcome", ${fields.fallbackReason},
      ${fields.latencyMs}::integer, ${fields.costUsd}::double precision,
      (now() AT TIME ZONE 'UTC')
    )
  `);

  return id;
});

export const markCircleTaskApplied = Effect.fn("circleChat.circleTaskLog.applied")(function* (
  id: string,
) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "CircleTaskLog" SET "outcome" = 'applied'::"CircleTaskLogOutcome"
    WHERE "id" = ${id} AND "outcome" = 'logged'
  `);
});

export const cardMessageIds = (cards: ReadonlyArray<ConversationCard>) =>
  Array.dedupe(
    Array.flatMap(cards, ({ lastMessages, openQuestions }) => [
      ...Array.map(lastMessages, ({ id }) => id),
      ...Array.map(openQuestions, ({ messageId }) => messageId),
    ]),
  );
