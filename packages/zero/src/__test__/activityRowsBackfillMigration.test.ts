import type { ActivityMemberSignal, ActivityRow } from "@reintersect/effect/schema";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "@effect/vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  ActivityOpenRequestsSchema,
  admitActivitySignal,
  applyActivityDomainAct,
} from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";

const migrationSql = readFileSync(
  new URL(
    "../../../database/prisma/migrations/20261222120100_activity_rows_backfill/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

const T0 = 1_760_000_000_000;

const entry = (fields: Record<string, unknown>) =>
  JSON.stringify({ actorId: "bea", at: T0, sourceKey: "n-1", target: null, verb: null, ...fields });

const fixtureSql = `
  CREATE TABLE "ActivityItem" (
    "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL, "subjectKey" TEXT NOT NULL,
    "subjectKind" TEXT NOT NULL, "subjectId" TEXT NOT NULL, "state" TEXT NOT NULL,
    "tier" TEXT NOT NULL, "reasons" JSONB NOT NULL DEFAULT '[]', "seenAt" TIMESTAMP(3),
    "doneAt" TIMESTAMP(3), "lastEventAt" TIMESTAMP(3) NOT NULL,
    "unread" BOOLEAN NOT NULL DEFAULT false, "readAt" TIMESTAMP(3), "deletedAt" TIMESTAMP(3),
    "hasOpenRequest" BOOLEAN NOT NULL DEFAULT false,
    "openRequests" JSONB NOT NULL DEFAULT '[]'
  );
  CREATE TABLE "ConnectCallMirror" ("id" TEXT PRIMARY KEY);
  INSERT INTO "ConnectCallMirror" ("id") VALUES ('mirror-1');
  INSERT INTO "ActivityItem"
    ("id", "memberId", "subjectKey", "subjectKind", "subjectId", "state", "tier", "reasons",
     "seenAt", "doneAt", "lastEventAt")
  VALUES
    ('mention', 'ada', 'conversation:post-1', 'conversation', 'post-1', 'seen', 'needsYou',
     '[${entry({ reason: "mentioned", tier: "needsYou", target: "comment-1", verb: "reply" })},
       ${entry({ reason: "inConversation", tier: "worthKnowing", sourceKey: "n-2" })}]',
     '2026-10-09 08:00:00', NULL, '2026-10-09 08:00:00'),
    ('call', 'ada', 'dm:bea', 'dm', 'bea', 'new', 'needsYou',
     '[${entry({ reason: "callLive", tier: "needsYou", target: "call-1", verb: "join" })},
       ${entry({ reason: "callLive", tier: "needsYou", target: "call-1", at: T0 + 5, sourceKey: "n-3" })}]',
     NULL, NULL, '2026-10-09 08:00:00'),
    ('mirror', 'ada', 'call:mirror-1', 'call', 'mirror-1', 'new', 'needsYou',
     '[${entry({ reason: "callLive", tier: "needsYou", target: "mirror-1", verb: "join" })}]',
     NULL, NULL, '2026-10-09 08:00:00'),
    ('approval', 'ada', 'agentChat:chat-1', 'agentChat', 'chat-1', 'snoozed', 'needsYou',
     '[${entry({ reason: "agentApproval", tier: "needsYou", verb: "approve" })}]',
     NULL, NULL, '2026-10-09 08:00:00'),
    ('done', 'ada', 'promise:p-1', 'promise', 'p-1', 'done', 'needsYou',
     '[${entry({ reason: "promiseDue", tier: "needsYou" })}]',
     NULL, '2026-10-09 09:00:00', '2026-10-09 08:00:00'),
    ('reopened', 'ada', 'promise:p-2', 'promise', 'p-2', 'new', 'needsYou',
     '[${entry({ reason: "promiseDue", tier: "needsYou", at: 0 })},
       ${entry({ reason: "promiseOverdue", tier: "needsYou", sourceKey: "n-4" })}]',
     NULL, '2025-01-01 00:00:00', '2026-10-09 08:00:00'),
    ('blank', 'ada', 'integration:i-1', 'integration', 'i-1', 'new', 'needsYou',
     '[${entry({ reason: "integrationLost", tier: "needsYou", sourceKey: "" })},
       ${JSON.stringify({ reason: "agentFailed", tier: "needsYou", actorId: null, at: T0 + 1, target: null, verb: null })}]',
     NULL, NULL, '2026-10-09 08:00:00');
`;

interface BackfilledRow {
  readonly id: string;
  readonly unread: boolean;
  readonly readAt: Date | null;
  readonly deletedAt: Date | null;
  readonly reasons: ReadonlyArray<unknown>;
  readonly hasOpenRequest: boolean;
  readonly openRequests: unknown;
}

const backfilled = Effect.gen(function* () {
  const db = yield* Effect.acquireRelease(
    Effect.promise(() => PGlite.create()),
    (pglite) => Effect.promise(() => pglite.close()),
  );

  yield* Effect.promise(() => db.exec(fixtureSql));
  yield* Effect.promise(() => db.exec(migrationSql));

  const { rows } = yield* Effect.promise(() =>
    db.query<BackfilledRow>(
      `SELECT "id", "unread", "readAt", "deletedAt", "reasons", "hasOpenRequest", "openRequests"
       FROM "ActivityItem"`,
    ),
  );

  return rows;
});

const rowOf = (rows: ReadonlyArray<BackfilledRow>, id: string, subject: ActivityRow["subject"]) => {
  const stored = Option.getOrThrow(Array.findFirst(rows, (row) => row.id === id));

  return {
    id,
    memberId: "ada",
    subject,
    reasons: [],
    openRequests: Schema.decodeUnknownSync(ActivityOpenRequestsSchema)(stored.openRequests),
    hasOpenRequest: stored.hasOpenRequest,
    lastStreamKey: null,
    lastEventAt: T0,
    readThroughKey: null,
    readAt: stored.readAt?.getTime() ?? null,
    unread: stored.unread,
    manualUnread: false,
    lastRepliedKey: null,
    snoozedUntil: null,
    deletedAt: null,
    deletedThroughKey: null,
    deleteUndo: null,
    snoozeUntilReply: false,
    unavailableAt: null,
    summaryRevision: 0,
    summaryGenerationCount: 0,
    lastSummaryAt: null,
  } satisfies ActivityRow;
};

const ordinarySignal = (subject: ActivityRow["subject"]): ActivityMemberSignal => ({
  kind: "new-post-activity",
  organizationId: "org-1",
  memberId: "ada",
  subject,
  occurrenceKey: "01JA0000000000000000000009",
  position: { streamKind: "conversation", streamId: subject.id, key: "01JA0000000000000000000009" },
  actorId: "bea",
  occurredAt: T0 + 100,
  readThroughKey: null,
  repliedThroughKey: null,
  readAt: null,
  repliedAt: null,
  watching: false,
  reason: "inConversation",
  tier: "worthKnowing",
  verb: null,
  target: null,
  request: null,
});

const identities = (row: Option.Option<ActivityRow>) =>
  Array.map(Option.getOrThrow(row).openRequests, ({ identity }) => identity);

describe("activity rows backfill migration", () => {
  it.scoped("derives open requests with catalogue identities where the reason allows", () =>
    Effect.gen(function* () {
      const rows = yield* backfilled;
      const byId = (id: string) => Option.getOrThrow(Array.findFirst(rows, (row) => row.id === id));

      expect(byId("mention")).toMatchObject({ unread: false, hasOpenRequest: true });
      expect(byId("mention").readAt).not.toBeNull();
      expect(byId("mention").openRequests).toEqual([
        {
          identity: "mention:comment-1",
          mode: "conversational",
          reason: "mentioned",
          tier: "needsYou",
          verb: "reply",
          target: "comment-1",
          actorId: "bea",
          occurrenceKey: "n-1",
          key: null,
          occurredAt: T0,
        },
      ]);
      expect(byId("call")).toMatchObject({ unread: true, hasOpenRequest: true });
      expect(byId("call").openRequests).toMatchObject([
        { identity: "call:call-1:join", mode: "exact", occurrenceKey: "n-3", occurredAt: T0 + 5 },
      ]);
      expect(byId("approval")).toMatchObject({ unread: true, hasOpenRequest: true });
      expect(byId("mirror").openRequests).toMatchObject([{ identity: "mirror:mirror-1:join" }]);
      expect(byId("approval").openRequests).toMatchObject([
        { identity: "legacy:n-1", mode: "exact" },
      ]);
      expect(byId("done").deletedAt).not.toBeNull();
      expect(byId("done").readAt).toEqual(byId("done").deletedAt);
      expect(byId("done")).toMatchObject({
        unread: false,
        reasons: [],
        hasOpenRequest: false,
        openRequests: [],
      });
      expect(byId("reopened")).toMatchObject({ deletedAt: null });
      expect(byId("reopened").openRequests).toMatchObject([{ identity: "promise:p-2" }]);
      expect(byId("blank").openRequests).toMatchObject([
        {
          identity: `legacy:integration:i-1:integrationLost:${T0}`,
          occurrenceKey: `integration:i-1:integrationLost:${T0}`,
        },
        {
          identity: `legacy:integration:i-1:agentFailed:${T0 + 1}`,
          occurrenceKey: `integration:i-1:agentFailed:${T0 + 1}`,
        },
      ]);
    }),
  );

  it.scoped(
    "keeps a migrated chip through an ordinary signal and settles it on the matching act",
    () =>
      Effect.gen(function* () {
        const rows = yield* backfilled;
        const conversation = { kind: "conversation", id: "post-1" } as const;
        const agentChat = { kind: "agentChat", id: "chat-1" } as const;
        const mentioned = admitActivitySignal({
          signal: ordinarySignal(conversation),
          row: Option.some(rowOf(rows, "mention", conversation)),
          records: [],
          rowId: "mention",
        });
        const replied = applyActivityDomainAct({
          act: {
            _tag: "replied",
            memberId: "ada",
            subject: conversation,
            position: null,
            at: T0 + 200,
          },
          row: mentioned.row,
        });
        const approval = Option.some(rowOf(rows, "approval", agentChat));
        const genericReply = applyActivityDomainAct({
          act: {
            _tag: "replied",
            memberId: "ada",
            subject: agentChat,
            position: null,
            at: T0 + 200,
          },
          row: approval,
        });
        const approved = applyActivityDomainAct({
          act: {
            _tag: "requestResolved",
            memberId: "ada",
            subject: agentChat,
            requestIdentity: "legacy:n-1",
            at: T0 + 200,
          },
          row: approval,
        });

        expect(Option.getOrThrow(mentioned.row).hasOpenRequest).toBe(true);
        expect(identities(mentioned.row)).toEqual(["mention:comment-1"]);
        expect(Option.getOrThrow(replied.row).hasOpenRequest).toBe(false);
        expect(identities(genericReply.row)).toEqual(["legacy:n-1"]);
        expect(Option.getOrThrow(approved.row).hasOpenRequest).toBe(false);
      }),
  );
});
