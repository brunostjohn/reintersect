import type { FeedContext, PageRequest, Pseudonymiser } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Record, Schema } from "effect";
import {
  dmWindowOf,
  eligibleCircleOrNone,
  eligibleOrganization,
  promisesWithDeletedLines,
} from "./dmScope.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { dayOf, inIdOrder, isoOrNull, windowOf } from "./records.ts";
import { redactIds, redactJson, redactPayloads, redactText } from "./redact.ts";
import { keyed, keysetPage, pageRows } from "./scope.ts";

const TASK_KEYSET = { id: Prisma.sql`task."id"`, at: Prisma.sql`task."createdAt"` };

export const dmTaskPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(TASK_KEYSET)}
    FROM "DmTaskLog" AS task
    WHERE ${eligibleOrganization(request.scope, Prisma.sql`task."organizationId"`)}
      AND ${eligibleCircleOrNone(request.scope, Prisma.sql`task."teamId"`)}
      ${keysetPage(TASK_KEYSET, request)}
  `);

const DM_TASK_SELECT = {
  id: true,
  task: true,
  source: true,
  pass: true,
  requestKey: true,
  pairMemberAId: true,
  pairMemberBId: true,
  pairStateRevision: true,
  teamId: true,
  callId: true,
  promiseId: true,
  messageIds: true,
  aliases: true,
  provider: true,
  model: true,
  reasoning: true,
  promptName: true,
  promptVersion: true,
  contractVersion: true,
  input: true,
  firstOutput: true,
  firstProblems: true,
  output: true,
  problems: true,
  repaired: true,
  outcome: true,
  decision: true,
  confidence: true,
  fallbackReason: true,
  latencyMs: true,
  costUsd: true,
  settledAt: true,
  createdAt: true,
} satisfies Prisma.DmTaskLogSelect;

type DmTaskRow = Prisma.DmTaskLogGetPayload<{ select: typeof DM_TASK_SELECT }>;

const pairOf = ({ pairMemberAId, pairMemberBId }: DmTaskRow) =>
  Option.all({
    memberAId: Option.fromNullable(pairMemberAId),
    memberBId: Option.fromNullable(pairMemberBId),
  });

const taskWindow = (pseudonymiser: Pick<Pseudonymiser, "person">) => (row: DmTaskRow) =>
  Option.match(Option.fromNullable(row.teamId), {
    onSome: (teamId) => windowOf(teamId, row.createdAt),
    onNone: () =>
      Option.match(pairOf(row), {
        onSome: dmWindowOf(pseudonymiser, row.createdAt),
        onNone: () => `${row.source}:${row.callId ?? row.id}:${dayOf(row.createdAt)}`,
      }),
  });

const AliasesSchema = Schema.Record({ key: Schema.String, value: Schema.String });

const declaredIds = (row: DmTaskRow) => [
  ...row.messageIds,
  ...Option.toArray(Option.fromNullable(row.promiseId)),
  ...Option.match(Schema.decodeUnknownOption(AliasesSchema)(row.aliases), {
    onNone: () => [],
    onSome: Record.values,
  }),
];

export const dmTaskRecords = Effect.fn("circleChat.export.dmTaskRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.dmTaskLog.findMany({ where: { id: { in: [...ids] } }, select: DM_TASK_SELECT }),
  );
  const brokenPromises = yield* promisesWithDeletedLines(Array.flatMap(rows, declaredIds));
  const gone = new Set([...context.gone, ...brokenPromises]);
  const windowFor = taskWindow(pseudonymiserFor(context, []));
  const pseudonymiser = pseudonymiserFor(context, Array.map(rows, windowFor));

  return Array.map(rows, (row) => {
    const window = windowFor(row);
    const {
      pairMemberAId: _pairMemberAId,
      pairMemberBId: _pairMemberBId,
      teamId,
      settledAt,
      createdAt,
      ...task
    } = row;
    const scrubText = (text: string) => pseudonymiser.text(window, redactText(gone, text));
    const { withheld, payloads } = redactPayloads({
      payloads: {
        input: row.input,
        firstOutput: row.firstOutput,
        output: row.output,
        decision: row.decision,
      },
      declared: declaredIds(row),
      gone,
    });

    return {
      ...task,
      pair: Option.getOrNull(
        Option.map(pairOf(row), ({ memberAId, memberBId }) => [
          pseudonymiser.person(memberAId),
          pseudonymiser.person(memberBId),
        ]),
      ),
      requestKey: pseudonymiser.text(window, row.requestKey),
      circleId: teamId,
      messageIds: redactIds(context.gone, row.messageIds),
      aliases: redactJson(context.gone, row.aliases),
      input: pseudonymiser.json(window, payloads.input),
      firstOutput: pseudonymiser.json(window, payloads.firstOutput),
      firstProblems: Array.map(row.firstProblems, scrubText),
      output: pseudonymiser.json(window, payloads.output),
      problems: Array.map(row.problems, scrubText),
      decision: pseudonymiser.json(window, payloads.decision),
      redacted: withheld,
      settledAt: isoOrNull(settledAt),
      createdAt: createdAt.toISOString(),
      window,
    };
  });
});
