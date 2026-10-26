import type { StoredActivity } from "./rows";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { legacyActivityColumns } from "@reintersect/effect/schema";
import { Array, Effect, HashSet } from "effect";

interface WriteActivityRowsOptions {
  readonly writes: ReadonlyArray<StoredActivity>;
  readonly knownActorIds: HashSet.HashSet<string>;
  readonly now: number;
}

const payloadOf = ({ writes, knownActorIds, now }: WriteActivityRowsOptions) =>
  Array.map(writes, (stored) => {
    const { row, context, placement } = stored;
    const legacy = legacyActivityColumns({ row, placement, now });

    return {
      ...row,
      ...context,
      ...legacy,
      postId: context.cardId,
      subjectKey: stored.subjectKey,
      subjectKind: row.subject.kind,
      subjectId: row.subject.id,
      reasonActorId:
        legacy.reasonActorId !== null && HashSet.has(knownActorIds, legacy.reasonActorId)
          ? legacy.reasonActorId
          : null,
      deleteKeys: stored.deleteKeys,
      snoozedReason: legacy.state === "snoozed" ? stored.snoozedReason : null,
    };
  });

export const writeActivityRows = Effect.fn("activity.rows.write")(function* (
  options: WriteActivityRowsOptions,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(options.writes)) return;

  const payload = JSON.stringify(payloadOf(options));

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ActivityItem" (
      "id", "memberId", "subjectKey", "subjectKind", "subjectId", "circleId", "postId", "title",
      "titleByMachine", "agentKind", "tier", "reason", "reasonActorId", "reasonAt", "reasons",
      "sourceKeys", "deleteKeys", "primaryVerb", "target", "urgency", "state", "snoozedUntil",
      "snoozeUntilReply", "snoozedReason", "seenAt", "doneAt", "lastEventAt", "newCount",
      "unread", "hasOpenRequest", "lastStreamKey", "readThroughKey", "readAt", "manualUnread",
      "lastRepliedKey", "openRequests", "deletedAt", "deletedThroughKey", "deleteUndo", "unavailableAt",
      "summaryRevision", "summaryGenerationCount", "lastSummaryAt", "createdAt", "updatedAt"
    )
    SELECT
      r."id", r."memberId", r."subjectKey", r."subjectKind"::"ActivitySubjectKind", r."subjectId",
      r."circleId", r."postId", r."title", r."titleByMachine", r."agentKind"::"ConversationType",
      r."tier"::"ActivityTier", r."reason"::"ActivityReason", r."reasonActorId",
      to_timestamp(r."reasonAt" / 1000.0) AT TIME ZONE 'UTC', r."reasons",
      ARRAY(SELECT jsonb_array_elements_text(r."sourceKeys")),
      ARRAY(SELECT jsonb_array_elements_text(r."deleteKeys")),
      r."primaryVerb"::"ActivityVerb", r."target", r."urgency", r."state"::"ActivityState",
      to_timestamp(r."snoozedUntil" / 1000.0) AT TIME ZONE 'UTC', r."snoozeUntilReply",
      r."snoozedReason"::"ActivityReason",
      to_timestamp(r."seenAt" / 1000.0) AT TIME ZONE 'UTC',
      to_timestamp(r."doneAt" / 1000.0) AT TIME ZONE 'UTC',
      to_timestamp(r."lastEventAt" / 1000.0) AT TIME ZONE 'UTC', r."newCount",
      r."unread", r."hasOpenRequest", r."lastStreamKey", r."readThroughKey",
      to_timestamp(r."readAt" / 1000.0) AT TIME ZONE 'UTC', r."manualUnread", r."lastRepliedKey",
      r."openRequests", to_timestamp(r."deletedAt" / 1000.0) AT TIME ZONE 'UTC',
      r."deletedThroughKey", r."deleteUndo",
      to_timestamp(r."unavailableAt" / 1000.0) AT TIME ZONE 'UTC',
      r."summaryRevision", r."summaryGenerationCount",
      to_timestamp(r."lastSummaryAt" / 1000.0) AT TIME ZONE 'UTC',
      (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${payload}::jsonb) AS r(
      "id" text, "memberId" text, "subjectKey" text, "subjectKind" text, "subjectId" text,
      "circleId" text, "postId" text, "title" text, "titleByMachine" boolean, "agentKind" text,
      "tier" text, "reason" text, "reasonActorId" text, "reasonAt" double precision,
      "reasons" jsonb, "sourceKeys" jsonb, "deleteKeys" jsonb, "primaryVerb" text, "target" text,
      "urgency" integer, "state" text, "snoozedUntil" double precision,
      "snoozeUntilReply" boolean, "snoozedReason" text, "seenAt" double precision,
      "doneAt" double precision, "lastEventAt" double precision, "newCount" integer,
      "unread" boolean, "hasOpenRequest" boolean, "lastStreamKey" text, "readThroughKey" text,
      "readAt" double precision, "manualUnread" boolean, "lastRepliedKey" text,
      "openRequests" jsonb, "deletedAt" double precision, "deletedThroughKey" text,
      "deleteUndo" jsonb,
      "unavailableAt" double precision, "summaryRevision" integer,
      "summaryGenerationCount" integer, "lastSummaryAt" double precision
    )
    ON CONFLICT ("memberId", "subjectKey") DO UPDATE SET
      "circleId" = EXCLUDED."circleId",
      "postId" = EXCLUDED."postId",
      "title" = EXCLUDED."title",
      "titleByMachine" = EXCLUDED."titleByMachine",
      "agentKind" = EXCLUDED."agentKind",
      "tier" = EXCLUDED."tier",
      "reason" = EXCLUDED."reason",
      "reasonActorId" = EXCLUDED."reasonActorId",
      "reasonAt" = EXCLUDED."reasonAt",
      "reasons" = EXCLUDED."reasons",
      "sourceKeys" = EXCLUDED."sourceKeys",
      "deleteKeys" = EXCLUDED."deleteKeys",
      "primaryVerb" = EXCLUDED."primaryVerb",
      "target" = EXCLUDED."target",
      "urgency" = EXCLUDED."urgency",
      "state" = EXCLUDED."state",
      "snoozedUntil" = EXCLUDED."snoozedUntil",
      "snoozeUntilReply" = EXCLUDED."snoozeUntilReply",
      "snoozedReason" = EXCLUDED."snoozedReason",
      "seenAt" = EXCLUDED."seenAt",
      "doneAt" = EXCLUDED."doneAt",
      "lastEventAt" = EXCLUDED."lastEventAt",
      "newCount" = EXCLUDED."newCount",
      "unread" = EXCLUDED."unread",
      "hasOpenRequest" = EXCLUDED."hasOpenRequest",
      "lastStreamKey" = EXCLUDED."lastStreamKey",
      "readThroughKey" = EXCLUDED."readThroughKey",
      "readAt" = EXCLUDED."readAt",
      "manualUnread" = EXCLUDED."manualUnread",
      "lastRepliedKey" = EXCLUDED."lastRepliedKey",
      "openRequests" = EXCLUDED."openRequests",
      "deletedAt" = EXCLUDED."deletedAt",
      "deletedThroughKey" = EXCLUDED."deletedThroughKey",
      "deleteUndo" = EXCLUDED."deleteUndo",
      "unavailableAt" = EXCLUDED."unavailableAt",
      "summaryRevision" = EXCLUDED."summaryRevision",
      "summaryGenerationCount" = EXCLUDED."summaryGenerationCount",
      "lastSummaryAt" = EXCLUDED."lastSummaryAt",
      "updatedAt" = EXCLUDED."updatedAt"
  `);
});
