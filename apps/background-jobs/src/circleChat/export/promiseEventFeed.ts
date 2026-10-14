import type {
  MemberPromiseCheckRun,
  MemberPromiseEvent,
  MemberPromiseRevision,
} from "@reintersect/database/generatedClient";
import type { FeedContext, PageRequest, Pseudonymiser } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { eligibleCircleOrNone, eligibleOrganization, promisesWithDeletedLines } from "./dmScope.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { dayOf, idsWithPrefix, inIdOrder, isoOrNull, scrubNullable } from "./records.ts";
import { DELETED, redactText } from "./redact.ts";
import { keyed, keysetPage, pageRows } from "./scope.ts";

const EVENT_PREFIX = "e:";

const REVISION_PREFIX = "r:";

const CHECK_PREFIX = "c:";

const prefixed = (prefix: string, column: string) => Prisma.raw(`'${prefix}' || ${column}`);

const PROMISE_HISTORY = Prisma.sql`
  SELECT
    ${prefixed(EVENT_PREFIX, `said."id"`)} AS "id", said."organizationId", said."teamId",
    said."createdAt"
  FROM "MemberPromiseEvent" AS said
  UNION ALL
  SELECT
    ${prefixed(REVISION_PREFIX, `change."id"`)}, change."organizationId", change."teamId",
    change."createdAt"
  FROM "MemberPromiseRevision" AS change
  UNION ALL
  SELECT
    ${prefixed(CHECK_PREFIX, `reread."id"`)}, reread."organizationId", reread."teamId",
    reread."createdAt"
  FROM "MemberPromiseCheckRun" AS reread
`;

const HISTORY_KEYSET = { id: Prisma.sql`history."id"`, at: Prisma.sql`history."createdAt"` };

export const promiseEventPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(HISTORY_KEYSET)}
    FROM (${PROMISE_HISTORY}) AS history
    WHERE ${eligibleOrganization(request.scope, Prisma.sql`history."organizationId"`)}
      AND ${eligibleCircleOrNone(request.scope, Prisma.sql`history."teamId"`)}
      ${keysetPage(HISTORY_KEYSET, request)}
  `);

const promiseWindow = (promiseId: string, at: Date) => `promise:${promiseId}:${dayOf(at)}`;

interface HistoryScrub {
  readonly pseudonymiser: Pseudonymiser;
  readonly gone: ReadonlySet<string>;
  readonly broken: ReadonlySet<string>;
}

interface HistoryRow {
  readonly id: string;
  readonly promiseId: string;
  readonly createdAt: Date;
}

const historyHeader = (prefix: string, { id, promiseId, createdAt }: HistoryRow) => ({
  id: `${prefix}${id}`,
  promiseId,
  window: promiseWindow(promiseId, createdAt),
});

const textOf = (scrub: HistoryScrub, row: HistoryRow, value: string | null) =>
  scrub.broken.has(row.promiseId) && value !== null
    ? DELETED
    : scrubNullable({
        pseudonymiser: scrub.pseudonymiser,
        window: promiseWindow(row.promiseId, row.createdAt),
        value,
      });

const lineOf = ({ gone }: HistoryScrub, value: string | null) =>
  value === null ? null : redactText(gone, value);

const personOrNull = ({ pseudonymiser }: HistoryScrub, memberId: string | null) =>
  Option.getOrNull(Option.map(Option.fromNullable(memberId), pseudonymiser.person));

const eventRecord = (scrub: HistoryScrub, event: MemberPromiseEvent) => ({
  ...historyHeader(EVENT_PREFIX, event),
  event: event.kind,
  source: event.source,
  circleId: event.teamId,
  actorId: event.byReintersect ? "reintersect" : personOrNull(scrub, event.actorId),
  byReintersect: event.byReintersect,
  via: event.via,
  fromStatus: event.fromStatus,
  toStatus: event.toStatus,
  sourceKey: lineOf(scrub, event.sourceKey),
  lineMessageId: lineOf(scrub, event.lineMessageId),
  ownerId: scrub.pseudonymiser.person(event.ownerMemberId),
  counterpartIds: Array.map(event.counterpartMemberIds, scrub.pseudonymiser.person),
  text: textOf(scrub, event, event.text),
  dueAt: isoOrNull(event.dueAt),
  confidence: event.confidence,
  extractorVersion: event.extractorVersion,
  taskLogId: event.taskLogId,
  checkRunId: event.checkRunId,
  closedEvidenceSource: event.closedEvidenceSource,
  closedEvidenceMessageId: lineOf(scrub, event.closedEvidenceMessageId),
  closedKind: event.closedKind,
  at: event.createdAt.toISOString(),
});

const revisionRecord = (scrub: HistoryScrub, revision: MemberPromiseRevision) => ({
  ...historyHeader(REVISION_PREFIX, revision),
  event: revision.kind,
  source: revision.source,
  circleId: revision.teamId,
  actorId: scrub.pseudonymiser.person(revision.byMemberId),
  changeKey: lineOf(scrub, revision.changeKey),
  previousSourceKey: lineOf(scrub, revision.previousSourceKey),
  previousText: textOf(scrub, revision, revision.previousText),
  previousDueAt: isoOrNull(revision.previousDueAt),
  text: textOf(scrub, revision, revision.text),
  dueAt: isoOrNull(revision.dueAt),
  confidence: revision.confidence,
  extractorVersion: revision.extractorVersion,
  taskLogId: revision.taskLogId,
  at: revision.createdAt.toISOString(),
});

const checkRecord = (scrub: HistoryScrub, check: MemberPromiseCheckRun) => ({
  ...historyHeader(CHECK_PREFIX, check),
  event: "checked",
  source: check.source,
  circleId: check.teamId,
  lineMessageId: lineOf(scrub, check.lineMessageId),
  checkKey: lineOf(scrub, check.checkKey),
  verdict: check.verdict,
  modelVerdict: check.modelVerdict,
  kind: check.kind,
  confidence: check.confidence,
  evidenceKey: lineOf(scrub, check.evidenceKey),
  evidenceMessageId: lineOf(scrub, check.evidenceMessageId),
  evidenceById: personOrNull(scrub, check.evidenceByMemberId),
  readThroughAt: check.readThroughAt.toISOString(),
  messageCount: check.messageCount,
  extractorVersion: check.extractorVersion,
  taskLogId: check.taskLogId,
  checkedAt: check.checkedAt.toISOString(),
  at: check.createdAt.toISOString(),
});

export const promiseEventRecords = Effect.fn("circleChat.export.promiseEventRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const events = yield* db.memberPromiseEvent.findMany({
    where: { id: { in: idsWithPrefix(ids, EVENT_PREFIX) } },
  });
  const revisions = yield* db.memberPromiseRevision.findMany({
    where: { id: { in: idsWithPrefix(ids, REVISION_PREFIX) } },
  });
  const checks = yield* db.memberPromiseCheckRun.findMany({
    where: { id: { in: idsWithPrefix(ids, CHECK_PREFIX) } },
  });
  const history = [...events, ...revisions, ...checks];
  const broken = yield* promisesWithDeletedLines(
    Array.dedupe(Array.map(history, ({ promiseId }) => promiseId)),
  );
  const scrub = {
    pseudonymiser: pseudonymiserFor(
      context,
      Array.map(history, ({ promiseId, createdAt }) => promiseWindow(promiseId, createdAt)),
    ),
    gone: context.gone,
    broken,
  };

  return inIdOrder(ids, [
    ...Array.map(events, (event) => eventRecord(scrub, event)),
    ...Array.map(revisions, (revision) => revisionRecord(scrub, revision)),
    ...Array.map(checks, (check) => checkRecord(scrub, check)),
  ]);
});
