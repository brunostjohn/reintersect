import type { Prisma } from "@reintersect/database/generatedClient";
import type { NotificationIds } from "#notificationsList";
import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashSet, Match } from "effect";
import { CircleChatSurfacesBackfill } from "./circleChatSurfaces";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

const ACTIVITY_CARRY_WINDOW = Duration.days(14);

const CARRIED_NOTIFICATION_TYPES: ReadonlyArray<NotificationIds> = [
  "conversation-waiting-on-you",
  "person-mentioned-in-post",
  "person-mentioned-in-comment",
  "chat-inline-reply",
  "new-post-activity",
  "new-circle-post",
  "post-decided",
  "poll-closed",
  "agent-needs-attention",
  "agent-needs-attention-shared",
  "agent-task-outcome",
  "agent-conversation-shared",
  "agent-conversation-initiated",
  "call-summary-ready",
  "call-recap-send",
  "app-stream-activity",
  "workspace-integration-needs-reconnect",
];

export const SURFACES_INCOMPLETE = "circle_chat_surfaces_incomplete";

export const surfacedWorkspaceIds = Effect.fn("backfills.activityItems.surfacedWorkspaces")(
  function* (workspaceIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const runs = yield* db.backfillRun.findMany({
      where: {
        definitionId: CircleChatSurfacesBackfill.id,
        mode: "execute",
        status: { in: ["completed", "completed_with_errors"] },
        OR: [{ scopeKind: "all" }, { workspaceIds: { hasSome: [...workspaceIds] } }],
      },
      select: { id: true, scopeKind: true, workspaceIds: true },
    });
    const failed = yield* db.backfillRunItem.findMany({
      where: {
        runId: { in: Array.map(runs, ({ id }) => id) },
        status: "failed",
        workspaceIds: { hasSome: [...workspaceIds] },
      },
      select: { runId: true, workspaceIds: true },
    });

    return HashSet.fromIterable(
      Array.filter(workspaceIds, (workspaceId) =>
        Array.some(
          runs,
          (run) =>
            (run.scopeKind === "all" || Array.contains(run.workspaceIds, workspaceId)) &&
            !Array.some(
              failed,
              (item) => item.runId === run.id && Array.contains(item.workspaceIds, workspaceId),
            ),
        ),
      ),
    );
  },
);

export const carriedNotificationsWhere = (cutoff: Date) =>
  ({
    isArchived: false,
    notificationType: { in: [...CARRIED_NOTIFICATION_TYPES] },
    createdAt: {
      gte: new Date(cutoff.getTime() - Duration.toMillis(ACTIVITY_CARRY_WINDOW)),
      lte: cutoff,
    },
  }) satisfies Prisma.NotificationWhereInput;

export const discoverActivityItems = Effect.fn("backfills.activityItems.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: {
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      createdAt: { lte: request.cutoff },
      organizationId: workspaceFilter(request.scope),
      notifications: { some: carriedNotificationsWhere(request.cutoff) },
    },
    select: { id: true, organizationId: true, deactivated: true },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });
  const surfaced = yield* surfacedWorkspaceIds(
    Array.dedupe(Array.map(members, ({ organizationId }) => organizationId)),
  );

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(members, ({ id, organizationId, deactivated }) => ({
      kind: "member",
      id,
      workspaceIds: [organizationId],
      attributes: Match.value({
        deactivated,
        surfaced: HashSet.has(surfaced, organizationId),
      }).pipe(
        Match.when({ deactivated: true }, () => ({ skipReason: "member_deactivated" })),
        Match.when({ surfaced: false }, () => ({ skipReason: SURFACES_INCOMPLETE })),
        Match.orElse(() => ({})),
      ),
    })),
  });
});
