import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, isoOrNull, windowOf } from "./records.ts";
import { redactJson, redactText } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, liveConversation, pageRows } from "./scope.ts";

const TASK_KEYSET = { id: Prisma.sql`task."id"`, at: Prisma.sql`task."createdAt"` };

const TASK_CONVERSATION = Prisma.sql`COALESCE(task."conversationId", task."postId")`;

export const cardTaskPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(TASK_KEYSET)}
    FROM "CardTaskLog" AS task
    JOIN "Team" AS circle ON circle."id" = task."teamId"
    WHERE ${eligibleCircle(request.scope)}
      AND (
        ${TASK_CONVERSATION} IS NULL
        OR (${liveConversation(request.scope, TASK_CONVERSATION)})
      )
      ${keysetPage(TASK_KEYSET, request)}
  `);

const CARD_TASK_SELECT = {
  id: true,
  teamId: true,
  postId: true,
  conversationId: true,
  cardRevision: true,
  task: true,
  role: true,
  requestKey: true,
  provider: true,
  pipeline: true,
  model: true,
  promptVersion: true,
  rulesVersion: true,
  contractVersion: true,
  input: true,
  firstOutput: true,
  firstProblems: true,
  output: true,
  problems: true,
  repaired: true,
  outcome: true,
  fallbackReason: true,
  latencyMs: true,
  costUsd: true,
  lineRetryAt: true,
  createdAt: true,
} satisfies Prisma.CardTaskLogSelect;

export const cardTaskRecords = Effect.fn("circleChat.export.cardTaskRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.cardTaskLog.findMany({ where: { id: { in: [...ids] } }, select: CARD_TASK_SELECT }),
  );
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, ({ teamId, createdAt }) => windowOf(teamId, createdAt)),
  );

  return Array.map(rows, ({ teamId, postId, conversationId, createdAt, ...task }) => {
    const window = windowOf(teamId, createdAt);
    const scrub = (value: unknown) => pseudonymiser.json(window, redactJson(context.gone, value));
    const scrubText = (text: string) => pseudonymiser.text(window, redactText(context.gone, text));

    return {
      ...task,
      circleId: teamId,
      conversationId: conversationId ?? postId,
      input: scrub(task.input),
      firstOutput: scrub(task.firstOutput),
      firstProblems: Array.map(task.firstProblems, scrubText),
      output: scrub(task.output),
      problems: Array.map(task.problems, scrubText),
      lineRetryAt: isoOrNull(task.lineRetryAt),
      createdAt: createdAt.toISOString(),
      window,
    };
  });
});
