import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, windowOf } from "./records.ts";
import { redactIds, redactJson, redactPayloads, redactText } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, pageRows } from "./scope.ts";

const TASK_KEYSET = { id: Prisma.sql`task."id"`, at: Prisma.sql`task."createdAt"` };

export const circleTaskPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(TASK_KEYSET)}
    FROM "CircleTaskLog" AS task
    JOIN "Team" AS circle ON circle."id" = task."teamId"
    WHERE ${eligibleCircle(request.scope)}
      ${keysetPage(TASK_KEYSET, request)}
  `);

const CIRCLE_TASK_SELECT = {
  id: true,
  teamId: true,
  task: true,
  role: true,
  pass: true,
  requestKey: true,
  day: true,
  provider: true,
  pipeline: true,
  model: true,
  reasoning: true,
  promptName: true,
  promptVersion: true,
  rulesVersion: true,
  contractVersion: true,
  privacy: true,
  postIds: true,
  messageIds: true,
  aliases: true,
  input: true,
  firstOutput: true,
  firstProblems: true,
  output: true,
  problems: true,
  repaired: true,
  reviewed: true,
  outcome: true,
  fallbackReason: true,
  latencyMs: true,
  costUsd: true,
  createdAt: true,
} satisfies Prisma.CircleTaskLogSelect;

export const circleTaskRecords = Effect.fn("circleChat.export.circleTaskRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.circleTaskLog.findMany({
      where: { id: { in: [...ids] } },
      select: CIRCLE_TASK_SELECT,
    }),
  );
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, ({ teamId, createdAt }) => windowOf(teamId, createdAt)),
  );

  return Array.map(rows, (row) => {
    const { teamId, input, firstOutput, output, reviewed, createdAt, ...task } = row;
    const window = windowOf(teamId, createdAt);
    const scrubText = (text: string) => pseudonymiser.text(window, redactText(context.gone, text));
    const { withheld, payloads } = redactPayloads({
      payloads: { input, firstOutput, output, reviewed },
      declared: [...row.messageIds, ...row.postIds],
      gone: context.gone,
    });

    return {
      ...task,
      circleId: teamId,
      postIds: redactIds(context.gone, row.postIds),
      messageIds: redactIds(context.gone, row.messageIds),
      aliases: redactJson(context.gone, row.aliases),
      input: pseudonymiser.json(window, payloads.input),
      firstOutput: pseudonymiser.json(window, payloads.firstOutput),
      firstProblems: Array.map(row.firstProblems, scrubText),
      output: pseudonymiser.json(window, payloads.output),
      problems: Array.map(row.problems, scrubText),
      reviewed: pseudonymiser.json(window, payloads.reviewed),
      redacted: withheld,
      createdAt: createdAt.toISOString(),
      window,
    };
  });
});
