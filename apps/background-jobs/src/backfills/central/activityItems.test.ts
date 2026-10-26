import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, PgliteTestService } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { removeActivityBySourceKeys } from "#lib/notifications/activityWriter";
import { ActivityItemsBackfill } from "./activityItems";

const CUTOFF = new Date("2026-10-01T12:00:00.000Z");
const DAY_MS = 86_400_000;
const ORG = "org";
const OTHER_ORG = "other-org";
const EVERYWHERE: BackfillScope = { kind: "all" };

const daysBefore = (days: number) => new Date(CUTOFF.getTime() - days * DAY_MS);

const FIXTURE_SQL = `
  SET session_replication_role = replica;
  INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId", "createdAt") VALUES
    ('circle', 'Launch', 'rocket', 'launch', '${ORG}', '2026-01-01');
  INSERT INTO "member" ("id", "organizationId", "userId", "role", "deactivated", "createdAt",
    "updatedAt") VALUES
    ('ana', '${ORG}', 'user-ana', 'member', false, '2026-01-01', now()),
    ('ben', '${ORG}', 'user-ben', 'member', false, '2026-01-01', now()),
    ('dee', '${ORG}', 'user-dee', 'member', true, '2026-01-01', now()),
    ('zed', '${OTHER_ORG}', 'user-zed', 'member', false, '2026-01-01', now());
  INSERT INTO "Actor" ("id", "kind", "memberId") VALUES ('ben', 'member', 'ben');
  INSERT INTO "TeamMessageBoardPost"
    ("id", "teamId", "authorId", "title", "content", "createdAt", "updatedAt")
  VALUES
    ('plan', 'circle', 'ben', '{"type":"doc","content":[]}', '{}', '2026-09-01', '2026-09-01'),
    ('aside', 'circle', 'ben', '{"type":"doc","content":[]}', '{}', '2026-09-01', '2026-09-01');
`;

interface FixtureNotification {
  readonly id: string;
  readonly memberId: string;
  readonly notificationType: string;
  readonly data: Readonly<Record<string, string | { readonly id: string }>>;
  readonly createdAt: Date;
  readonly isRead?: boolean;
  readonly isArchived?: boolean;
  readonly deleteKeys?: ReadonlyArray<string>;
}

const NOTIFICATIONS: ReadonlyArray<FixtureNotification> = [
  {
    id: "mention",
    memberId: "ana",
    notificationType: "person-mentioned-in-comment",
    data: { postId: "plan", replyId: "reply-1", actor: { id: "ben" } },
    createdAt: daysBefore(3),
    deleteKeys: ["post::plan", "comment::reply-1"],
  },
  {
    id: "activity",
    memberId: "ana",
    notificationType: "new-post-activity",
    data: { postId: "plan", firstReplyId: "reply-2", actor: { id: "ben" } },
    createdAt: daysBefore(1),
    deleteKeys: ["post::plan"],
  },
  {
    id: "decided",
    memberId: "ana",
    notificationType: "post-decided",
    data: { postId: "plan" },
    createdAt: daysBefore(2),
    isRead: true,
  },
  {
    id: "bystander",
    memberId: "ana",
    notificationType: "new-post-activity",
    data: { postId: "aside", firstReplyId: "reply-3" },
    createdAt: daysBefore(1),
  },
  {
    id: "agent-done",
    memberId: "ana",
    notificationType: "agent-task-outcome",
    data: { conversationId: "agent-chat", outcome: "done" },
    createdAt: daysBefore(4),
  },
  {
    id: "agent-shared",
    memberId: "ana",
    notificationType: "agent-conversation-shared",
    data: { conversationId: "shared-chat", actor: { id: "ben" } },
    createdAt: daysBefore(5),
    isRead: true,
  },
  {
    id: "reconnect",
    memberId: "ana",
    notificationType: "workspace-integration-needs-reconnect",
    data: { integrationId: "integration-1", actor: { id: "gone" } },
    createdAt: daysBefore(13),
  },
  {
    id: "too-old",
    memberId: "ana",
    notificationType: "conversation-waiting-on-you",
    data: { postId: "aside" },
    createdAt: daysBefore(15),
  },
  {
    id: "archived",
    memberId: "ana",
    notificationType: "person-mentioned-in-post",
    data: { postId: "aside" },
    createdAt: daysBefore(2),
    isArchived: true,
  },
  {
    id: "stale-kind",
    memberId: "ana",
    notificationType: "call-reminder",
    data: { callId: "call-1" },
    createdAt: daysBefore(2),
  },
  {
    id: "after-cutoff",
    memberId: "ana",
    notificationType: "new-circle-post",
    data: { postId: "aside" },
    createdAt: daysBefore(-1),
  },
  {
    id: "deactivated",
    memberId: "dee",
    notificationType: "post-decided",
    data: { postId: "plan" },
    createdAt: daysBefore(2),
  },
  {
    id: "elsewhere",
    memberId: "zed",
    notificationType: "workspace-integration-needs-reconnect",
    data: { integrationId: "integration-9" },
    createdAt: daysBefore(2),
  },
];

interface SurfacesRunOptions {
  readonly status: string;
  readonly workspaceIds?: ReadonlyArray<string>;
  readonly mode?: string;
  readonly retryOfId?: string;
}

const surfacesRun = ({
  status,
  workspaceIds,
  mode = "execute",
  retryOfId,
}: SurfacesRunOptions) => ({
  id: createId(),
  definitionId: "circle-chat-surfaces",
  definitionVersion: 2,
  mode,
  status,
  scopeKind: workspaceIds === undefined ? "all" : "workspaces",
  workspaceIds: [...(workspaceIds ?? [])],
  parameters: {},
  cutoff: CUTOFF,
  discoveryComplete: true,
  concurrency: 4,
  itemsPerMinute: 60,
  requestedBy: "ops@example.test",
  requestId: createId(),
  requestFingerprint: "circle-chat-surfaces",
  retryOfId,
});

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;
  const { pglite } = yield* PgliteTestService;

  yield* Effect.promise(() => pglite.exec(FIXTURE_SQL));
  yield* db.conversationCard.createMany({
    data: [
      { id: "plan", teamId: "circle", titleText: "Launch plan", titleSource: "person" },
      { id: "aside", teamId: "circle", titleText: "Side note", titleSource: "machine" },
    ],
  });
  yield* db.conversationMember.create({
    data: { id: "plan_ana", teamId: "circle", postId: "plan", memberId: "ana", participant: true },
  });
  yield* db.memberAgentConversation.createMany({
    data: [
      { id: "agent-chat", memberId: "ana", organizationId: ORG, title: "Ship the fix" },
      {
        id: "shared-chat",
        memberId: "ben",
        organizationId: ORG,
        title: "Fix the build",
        conversationType: "claudeCode",
      },
    ],
  });
  yield* db.notification.createMany({
    data: Array.map(NOTIFICATIONS, ({ deleteKeys, ...notification }) => ({
      ...notification,
      body: "Notification",
      deleteKeys: [...(deleteKeys ?? [])],
    })),
  });
  yield* db.activityItem.create({
    data: {
      id: "handled",
      memberId: "ana",
      subjectKey: "agentChat:agent-chat",
      subjectKind: "agentChat",
      subjectId: "agent-chat",
      tier: "worthKnowing",
      reason: "agentDone",
      reasonAt: daysBefore(4),
      lastEventAt: daysBefore(4),
      state: "done",
      doneAt: daysBefore(3),
    },
  });
  yield* db.backfillRun.create({ data: surfacesRun({ status: "completed" }) });
  yield* Effect.promise(() => pglite.exec("SET session_replication_role = origin;"));
});

const processRequest = (
  memberId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "member", id: memberId, workspaceIds: [ORG], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readItems = Effect.gen(function* () {
  const db = yield* PrismaService;

  const items = yield* db.activityItem.findMany({});

  return Array.sort(
    Array.map(items, ({ createdAt, updatedAt, ...item }) => item),
    BY_ID,
  );
});

const UNSET = {
  urgency: 0,
  snoozedUntil: null,
  snoozeUntilReply: false,
  snoozedReason: null,
  doneAt: null,
  unread: false,
  hasOpenRequest: false,
  lastStreamKey: null,
  readThroughKey: null,
  readAt: null,
  manualUnread: false,
  lastRepliedKey: null,
  openRequests: [],
  deletedAt: null,
  deletedThroughKey: null,
  deleteUndo: null,
  unavailableAt: null,
  summary: null,
  summaryRevision: 0,
  summaryGenerationCount: 0,
  lastSummaryAt: null,
};

const EXPECTED_ITEMS = [
  {
    ...UNSET,
    id: "act_agent-shared",
    memberId: "ana",
    subjectKey: "agentChat:shared-chat",
    subjectKind: "agentChat",
    subjectId: "shared-chat",
    circleId: null,
    postId: null,
    title: "Fix the build",
    titleByMachine: true,
    agentKind: "claudeCode",
    tier: "worthKnowing",
    reason: "agentShared",
    reasonActorId: "ben",
    reasonAt: daysBefore(5),
    reasons: [
      {
        reason: "agentShared",
        tier: "worthKnowing",
        actorId: "ben",
        at: daysBefore(5).getTime(),
        sourceKey: "agent-shared",
        target: null,
        verb: "openChat",
      },
    ],
    sourceKeys: ["agent-shared"],
    deleteKeys: [],
    primaryVerb: "openChat",
    target: null,
    state: "seen",
    seenAt: daysBefore(5),
    lastEventAt: daysBefore(5),
    newCount: 1,
    readAt: daysBefore(5),
  },
  {
    ...UNSET,
    id: "act_mention",
    memberId: "ana",
    subjectKey: "conversation:plan",
    subjectKind: "conversation",
    subjectId: "plan",
    circleId: "circle",
    postId: "plan",
    title: "Launch plan",
    titleByMachine: false,
    agentKind: null,
    tier: "needsYou",
    reason: "mentioned",
    reasonActorId: "ben",
    reasonAt: daysBefore(3),
    reasons: [
      {
        reason: "mentioned",
        tier: "needsYou",
        actorId: "ben",
        at: daysBefore(3).getTime(),
        sourceKey: "mention",
        target: "reply-1",
        verb: "reply",
      },
      {
        reason: "decided",
        tier: "worthKnowing",
        actorId: null,
        at: daysBefore(2).getTime(),
        sourceKey: "decided",
        target: null,
        verb: "readDecision",
      },
      {
        reason: "inConversation",
        tier: "worthKnowing",
        actorId: "ben",
        at: daysBefore(1).getTime(),
        sourceKey: "activity",
        target: "reply-2",
        verb: null,
      },
    ],
    sourceKeys: ["mention", "decided", "activity"],
    deleteKeys: ["post::plan", "comment::reply-1"],
    primaryVerb: "reply",
    target: "reply-1",
    state: "new",
    seenAt: null,
    lastEventAt: daysBefore(1),
    newCount: 2,
    unread: true,
    hasOpenRequest: true,
    openRequests: [
      {
        identity: "mention:reply-1",
        mode: "conversational",
        reason: "mentioned",
        tier: "needsYou",
        verb: "reply",
        target: "reply-1",
        actorId: "ben",
        occurrenceKey: "mention",
        key: null,
        occurredAt: daysBefore(3).getTime(),
      },
    ],
  },
  {
    ...UNSET,
    id: "act_reconnect",
    memberId: "ana",
    subjectKey: "integration:integration-1",
    subjectKind: "integration",
    subjectId: "integration-1",
    circleId: null,
    postId: null,
    title: null,
    titleByMachine: false,
    agentKind: null,
    tier: "needsYou",
    reason: "integrationLost",
    reasonActorId: null,
    reasonAt: daysBefore(13),
    reasons: [
      {
        reason: "integrationLost",
        tier: "needsYou",
        actorId: null,
        at: daysBefore(13).getTime(),
        sourceKey: "reconnect",
        target: null,
        verb: "reconnect",
      },
    ],
    sourceKeys: ["reconnect"],
    deleteKeys: [],
    primaryVerb: "reconnect",
    target: null,
    state: "new",
    seenAt: null,
    lastEventAt: daysBefore(13),
    newCount: 1,
    unread: true,
    hasOpenRequest: true,
    openRequests: [
      {
        identity: "legacy:reconnect",
        mode: "exact",
        reason: "integrationLost",
        tier: "needsYou",
        verb: "reconnect",
        target: null,
        actorId: null,
        occurrenceKey: "reconnect",
        key: null,
        occurredAt: daysBefore(13).getTime(),
      },
    ],
  },
];

const testLayer = () => createAllDbsLayer({ seed: false });

describe("ActivityItemsBackfill", () => {
  it.effect(
    "writes one item per subject the way the worker classifies each notification",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const handled = yield* readItems;
        const result = yield* ActivityItemsBackfill.process(processRequest("ana"));
        const items = yield* readItems;

        expect(result).toEqual({
          status: "succeeded",
          metrics: { items: 3, notifications: 7 },
        });
        expect(items).toEqual(Array.sort([...EXPECTED_ITEMS, ...handled], BY_ID));
        expect(handled).toMatchObject([{ id: "handled", state: "done" }]);

        const rerun = yield* ActivityItemsBackfill.process(processRequest("ana"));

        expect(rerun).toEqual({ status: "skipped", reason: "nothing_to_write" });
        expect(yield* readItems).toEqual(items);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "discovers the members with recent notifications and leaves the rest alone",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const discover = (scope: BackfillScope) =>
          ActivityItemsBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });
        const everywhere = yield* discover(EVERYWHERE);
        const workspace = yield* discover({ kind: "workspaces", workspaceIds: [ORG] });
        const outside = yield* ActivityItemsBackfill.process(
          processRequest("zed", { kind: "workspaces", workspaceIds: [ORG] }),
        );
        const deactivated = yield* ActivityItemsBackfill.process(processRequest("dee"));
        const quiet = yield* ActivityItemsBackfill.process(processRequest("ben"));

        expect(everywhere.nextCursor).toBeNull();
        expect(everywhere.items).toEqual([
          { kind: "member", id: "ana", workspaceIds: [ORG], attributes: {} },
          {
            kind: "member",
            id: "dee",
            workspaceIds: [ORG],
            attributes: { skipReason: "member_deactivated" },
          },
          { kind: "member", id: "zed", workspaceIds: [OTHER_ORG], attributes: {} },
        ]);
        expect(Array.map(workspace.items, ({ id }) => id)).toEqual(["ana", "dee"]);
        expect(outside).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(deactivated).toEqual({ status: "skipped", reason: "member_deactivated" });
        expect(quiet).toEqual({ status: "skipped", reason: "nothing_to_write" });
        expect(Array.map(yield* readItems, ({ id }) => id)).toEqual(["handled"]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "finishes one member at a time, so a paused run resumes with the rest",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture;

        yield* ActivityItemsBackfill.process(processRequest("ana"));
        const paused = yield* readItems;

        yield* db.activityItem.update({
          where: { id: "act_mention" },
          data: { state: "done", doneAt: CUTOFF },
        });
        const resumed = yield* ActivityItemsBackfill.process(processRequest("zed"));
        const again = yield* ActivityItemsBackfill.process(processRequest("ana"));

        const finished = yield* readItems;

        expect(Array.map(paused, ({ memberId }) => memberId)).not.toContain("zed");
        expect(resumed).toEqual({
          status: "succeeded",
          metrics: { items: 1, notifications: 1 },
        });
        expect(again).toEqual({ status: "skipped", reason: "nothing_to_write" });
        expect(finished).toHaveLength(paused.length + 1);
        expect(finished).toContainEqual(
          expect.objectContaining({ id: "act_mention", state: "done", doneAt: CUTOFF }),
        );
        expect(finished).toContainEqual(
          expect.objectContaining({
            id: "act_elsewhere",
            memberId: "zed",
            subjectKey: "integration:integration-9",
            state: "new",
          }),
        );
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "refuses a workspace until its circle chat surfaces run has completed without failures there",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture;
        yield* db.backfillRun.deleteMany({});

        const skipReasons = ActivityItemsBackfill.discover({
          scope: EVERYWHERE,
          cutoff: CUTOFF,
          cursor: null,
          parameters: {},
        }).pipe(
          Effect.map(({ items }) => Array.map(items, ({ id, attributes }) => ({ id, attributes }))),
        );
        const unsurfaced = yield* skipReasons;
        const refused = yield* ActivityItemsBackfill.process(processRequest("ana"));

        yield* db.backfillRun.createMany({
          data: [
            surfacesRun({ status: "running" }),
            surfacesRun({ status: "completed", mode: "preview" }),
          ],
        });
        const failedHere = yield* db.backfillRun.create({
          data: surfacesRun({ status: "completed_with_errors", workspaceIds: [ORG, OTHER_ORG] }),
        });
        yield* db.backfillRunItem.create({
          data: {
            runId: failedHere.id,
            key: "circle:circle",
            workspaceIds: [ORG],
            target: { kind: "circle", id: "circle", workspaceIds: [ORG], attributes: {} },
            status: "failed",
            errorCode: "execution_failed",
          },
        });
        const partly = yield* skipReasons;
        const stillRefused = yield* ActivityItemsBackfill.process(processRequest("ana"));
        const elsewhere = yield* ActivityItemsBackfill.process(processRequest("zed"));

        const beforeRetry = yield* readItems;

        yield* db.backfillRun.create({
          data: surfacesRun({
            status: "completed",
            workspaceIds: [ORG, OTHER_ORG],
            retryOfId: failedHere.id,
          }),
        });
        const accepted = yield* ActivityItemsBackfill.process(processRequest("ana"));

        expect(unsurfaced).toEqual([
          { id: "ana", attributes: { skipReason: "circle_chat_surfaces_incomplete" } },
          { id: "dee", attributes: { skipReason: "member_deactivated" } },
          { id: "zed", attributes: { skipReason: "circle_chat_surfaces_incomplete" } },
        ]);
        expect(refused).toEqual({ status: "skipped", reason: "circle_chat_surfaces_incomplete" });
        expect(partly).toEqual([
          { id: "ana", attributes: { skipReason: "circle_chat_surfaces_incomplete" } },
          { id: "dee", attributes: { skipReason: "member_deactivated" } },
          { id: "zed", attributes: {} },
        ]);
        expect(stillRefused).toEqual({
          status: "skipped",
          reason: "circle_chat_surfaces_incomplete",
        });
        expect(elsewhere).toEqual({ status: "succeeded", metrics: { items: 1, notifications: 1 } });
        expect(Array.map(beforeRetry, ({ id }) => id)).toEqual(["act_elsewhere", "handled"]);
        expect(accepted).toEqual({ status: "succeeded", metrics: { items: 3, notifications: 7 } });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "merges every notification on a subject, so withdrawing one source keeps the others",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture;
        yield* ActivityItemsBackfill.process(processRequest("ana"));

        const conversationItem = db.activityItem.findUniqueOrThrow({
          where: { id: "act_mention" },
          select: { state: true, reason: true, sourceKeys: true, deleteKeys: true },
        });
        const carried = yield* conversationItem;

        yield* removeActivityBySourceKeys({ memberIds: ["ana"], sourceKeys: ["mention"] });
        const withoutMention = yield* conversationItem;

        yield* removeActivityBySourceKeys({ memberIds: ["ana"], sourceKeys: ["activity"] });
        const withoutActivity = yield* conversationItem;

        expect(carried).toEqual({
          state: "new",
          reason: "mentioned",
          sourceKeys: ["mention", "decided", "activity"],
          deleteKeys: ["post::plan", "comment::reply-1"],
        });
        expect(withoutMention).toEqual({
          state: "new",
          reason: "inConversation",
          sourceKeys: ["decided", "activity"],
          deleteKeys: ["post::plan", "comment::reply-1"],
        });
        expect(withoutActivity).toEqual({
          state: "new",
          reason: "decided",
          sourceKeys: ["decided"],
          deleteKeys: ["post::plan", "comment::reply-1"],
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
