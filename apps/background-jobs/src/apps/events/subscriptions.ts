import type { AppCircleReach } from "@reintersect/effect/services";
import type { CircleEventType, EventCircle, EventInstall } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  appReachesCircle,
  LIVE_APP_INSTALL_STATUSES,
  loadAppCircleReach,
  manifestEventsOf,
} from "@reintersect/effect/services";
import { Array, Effect, Match } from "effect";

const CIRCLE_EVENT_SCOPES = {
  "decision.published": "decisions:read",
  "decision.updated": "decisions:read",
  "call.recapReady": "calls:read",
  "post.created": "conversations:read",
  "reply.created": "conversations:read",
  "app.mentioned": "conversations:read",
  "message.filed": "conversations:read",
  "conversation.updated": "conversations:read",
  "conversation.agreed": "conversations:read",
} as const satisfies Record<CircleEventType, string>;

export const loadEventInstalls = Effect.fn("appEvents.loadInstalls")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const installs = yield* db.appInstall.findMany({
    where: {
      organizationId,
      status: { in: [...LIVE_APP_INSTALL_STATUSES] },
      app: { archivedAt: null },
    },
    select: {
      id: true,
      kind: true,
      memberId: true,
      scopes: true,
      version: { select: { manifest: true } },
    },
  });

  return Array.map(
    installs,
    ({ version, ...install }): EventInstall => ({
      ...install,
      events: manifestEventsOf(version.manifest),
    }),
  );
});

export const receives = (type: CircleEventType) => (install: EventInstall) =>
  Array.contains(install.events, type) && Array.contains(install.scopes, CIRCLE_EVENT_SCOPES[type]);

export const hearsMention =
  (circle: EventCircle, reach: AppCircleReach) => (install: EventInstall) =>
    Match.value(install.kind).pipe(
      Match.when("Workspace", () => !circle.external),
      Match.when("DevMember", () => appReachesCircle(circle, reach)(install)),
      Match.exhaustive,
    );

export const circleEventRecipients = Effect.fn("appEvents.circleRecipients")(function* (
  circle: EventCircle,
  type: CircleEventType,
) {
  const installs = Array.filter(yield* loadEventInstalls(circle.orgId), receives(type));
  const reach = yield* loadAppCircleReach(circle.id, installs);

  return Array.filter(installs, appReachesCircle(circle, reach));
});
