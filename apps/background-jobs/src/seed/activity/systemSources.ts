import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Duration, Effect, Option } from "effect";
import { seedCuid } from "./ids";

export const SEED_SYSTEM_IDS = {
  integration: seedCuid("seedact-integration-granola"),
  appStream: seedCuid("seedact-app-stream"),
  appStreamActor: seedCuid("seedact-app-stream-actor"),
  appThread: seedCuid("seedact-app-thread"),
};

const HOUR = Duration.toMillis(Duration.hours(1));

export const seedReconnectIntegration = Effect.fn("seed.activity.reconnectIntegration")(function* (
  now: number,
) {
  const db = yield* PrismaService;

  const existing = yield* db.workspaceIntegration.findFirst({
    where: { organizationId: REINTERSECT_ORG_ID, provider: "Granola" },
    select: { id: true, refreshFailedAt: true },
  });

  if (existing !== null && existing.id !== SEED_SYSTEM_IDS.integration) return Option.none();

  const integration =
    existing ??
    (yield* db.workspaceIntegration.create({
      data: {
        id: SEED_SYSTEM_IDS.integration,
        organizationId: REINTERSECT_ORG_ID,
        provider: "Granola",
        installedByMemberId: AUSTIN_MEMBER_ID,
        status: "Active",
        accountLabel: "Austin's Granola",
        refreshFailedAt: new Date(now - 2 * HOUR),
      },
      select: { id: true, refreshFailedAt: true },
    }));

  return Option.map(Option.fromNullable(integration.refreshFailedAt), (failedAt) => ({
    integrationId: integration.id,
    failedAt: failedAt.getTime(),
  }));
});

export const seedAppStreamEvent = Effect.fn("seed.activity.appStreamEvent")(function* (
  now: number,
) {
  const db = yield* PrismaService;

  const existing = yield* db.appStreamLogEntry.findFirst({
    where: { postId: SEED_SYSTEM_IDS.appThread },
    select: { id: true },
  });

  if (existing !== null) return { appStreamId: SEED_SYSTEM_IDS.appStream, eventId: existing.id };

  const at = new Date(now - 45 * 60_000);
  const eventId = deterministicUlid(at.getTime(), SEED_SYSTEM_IDS.appThread);

  yield* db.appStream.create({
    data: {
      id: SEED_SYSTEM_IDS.appStream,
      teamId: ALL_HANDS_TEAM_ID,
      name: "Deploys",
      createdAt: new Date(now - 24 * HOUR),
      activity: { create: { lastEventAt: at, eventCount: 1 } },
    },
  });
  yield* db.actor.create({
    data: {
      id: SEED_SYSTEM_IDS.appStreamActor,
      kind: "app",
      appStreamId: SEED_SYSTEM_IDS.appStream,
      personaKey: "",
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: SEED_SYSTEM_IDS.appThread,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: SEED_SYSTEM_IDS.appStreamActor,
      appStreamId: SEED_SYSTEM_IDS.appStream,
      appThreadKey: "deploy-482",
      title: textDocument("Deploy #482 to production"),
      content: textDocument("Shipped main@4f2c1d to production. All 214 checks passed."),
      createdAt: at,
      lastAppActivityAt: at,
      counts: { create: { appEventCount: 1, lastAppEventAt: at, updatedAt: at } },
    },
  });
  yield* db.appStreamLogEntry.create({
    data: {
      id: eventId,
      teamId: ALL_HANDS_TEAM_ID,
      appStreamId: SEED_SYSTEM_IDS.appStream,
      postId: SEED_SYSTEM_IDS.appThread,
      createdAt: at,
    },
  });

  return { appStreamId: SEED_SYSTEM_IDS.appStream, eventId };
});
