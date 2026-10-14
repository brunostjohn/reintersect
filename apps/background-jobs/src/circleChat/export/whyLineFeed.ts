import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { eligibleOrganization } from "./dmScope.ts";
import { pseudonymiserFor, scrubSecrets } from "./pseudonymise.ts";
import { inIdOrder, scrubNullable, windowOf } from "./records.ts";
import { DELETED, redactIds, redactPayloads } from "./redact.ts";
import { keyed, keysetPage, pageRows } from "./scope.ts";

const RUN_KEYSET = { id: Prisma.sql`run."id"`, at: Prisma.sql`run."createdAt"` };

export const whyLinePageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(RUN_KEYSET)}
    FROM "ReferenceContextRun" AS run
    WHERE ${eligibleOrganization(request.scope, Prisma.sql`run."organizationId"`)}
      ${keysetPage(RUN_KEYSET, request)}
  `);

const WHY_LINE_SELECT = {
  id: true,
  status: true,
  reason: true,
  model: true,
  promptVersion: true,
  recordRevision: true,
  input: true,
  output: true,
  inputMessageIds: true,
  latencyMs: true,
  costUsd: true,
  createdAt: true,
  referenceContext: {
    select: {
      id: true,
      postId: true,
      commentId: true,
      hostKey: true,
      provider: true,
      externalRef: true,
      line: true,
      crossable: true,
      post: { select: { teamId: true } },
      comment: { select: { teamId: true } },
    },
  },
} satisfies Prisma.ReferenceContextRunSelect;

export const whyLineRecords = Effect.fn("circleChat.export.whyLineRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.referenceContextRun.findMany({
      where: { id: { in: [...ids] } },
      select: WHY_LINE_SELECT,
    }),
  );
  const circleOf = ({ referenceContext: { post, comment } }: (typeof rows)[number]) =>
    post?.teamId ?? comment?.teamId ?? null;
  const windowFor = (row: (typeof rows)[number]) =>
    windowOf(circleOf(row) ?? context.people.organizationId, row.createdAt);
  const pseudonymiser = pseudonymiserFor(context, Array.map(rows, windowFor));

  return Array.map(rows, (row) => {
    const window = windowFor(row);
    const { referenceContext: reference } = row;
    const { withheld, payloads } = redactPayloads({
      payloads: { input: row.input, output: row.output },
      declared: row.inputMessageIds,
      gone: context.gone,
    });

    return {
      id: row.id,
      referenceContextId: reference.id,
      circleId: circleOf(row),
      conversationId: reference.postId,
      messageId:
        reference.commentId !== null && context.gone.has(reference.commentId)
          ? DELETED
          : reference.commentId,
      hostKey: scrubSecrets(reference.hostKey),
      provider: reference.provider,
      externalRef: scrubSecrets(reference.externalRef),
      crossable: reference.crossable,
      lineNow: scrubNullable({ pseudonymiser, window, value: reference.line }),
      status: row.status,
      reason: row.reason,
      model: row.model,
      promptVersion: row.promptVersion,
      recordRevision: row.recordRevision,
      input: pseudonymiser.json(window, payloads.input),
      output: pseudonymiser.json(window, payloads.output),
      inputMessageIds: redactIds(context.gone, row.inputMessageIds),
      redacted: withheld,
      latencyMs: row.latencyMs,
      costUsd: row.costUsd,
      createdAt: row.createdAt.toISOString(),
      window,
    };
  });
});
