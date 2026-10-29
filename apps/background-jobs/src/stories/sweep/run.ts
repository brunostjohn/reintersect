import type { StoryUnitPage, StoryUnitPageOptions } from "#stories/units/types";
import type { StorySweepFeed } from "./types.ts";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, HashMap, Number } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { agentChatUnitPage } from "#stories/units/agentChat";
import { callUnitPage } from "#stories/units/call";
import { codingSessionUnitPage } from "#stories/units/codingSession";
import { conversationUnitPage } from "#stories/units/conversation";
import { dmWindowUnitPage } from "#stories/units/dm";
import { finishBackfill, sweepBackfilled } from "./backfill.ts";
import { loadSweepCursors } from "./cursors.ts";
import { deletedAgentChatPage, tombstonePage } from "./deletions.ts";
import { sweepFeed } from "./feed.ts";
import { repairUnitEmbeddings } from "./repair.ts";

export const STORY_SWEEP_LAG = Duration.seconds(30);

const sweepLockId = (organizationId: string) => `stories-sweep:${organizationId}`;

export const sweepOrganizationUnits = Effect.fn("stories.sweep.organization")(function* (
  organizationId: string,
) {
  const redis = yield* RedisClientService;
  const scheduling = yield* StoryScheduling;

  const held = yield* redis.synchronizedMutex(sweepLockId(organizationId)).lock.pipe(
    Effect.as(true),
    Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
  );

  if (!held) {
    return yield* Effect.logInfo("Another sweep holds this workspace's story units", {
      organizationId,
    });
  }

  const nowMs = yield* Clock.currentTimeMillis;
  const horizonMs = nowMs - Duration.toMillis(STORY_SWEEP_LAG);
  const cursors = yield* loadSweepCursors(organizationId);
  const backfilled = yield* sweepBackfilled(organizationId);
  const sweep = <E, R>(
    feed: StorySweepFeed,
    load: (options: StoryUnitPageOptions) => Effect.Effect<StoryUnitPage, E, R>,
  ) => sweepFeed({ organizationId, feed, after: HashMap.get(cursors, feed), horizonMs, load });

  const feeds = yield* Effect.all([
    sweep("conversation", conversationUnitPage),
    sweep("call", callUnitPage),
    sweep("dmWindow", dmWindowUnitPage),
    sweep("agentChat", agentChatUnitPage),
    sweep("codingSession", codingSessionUnitPage),
    sweep("agentChatDeleted", deletedAgentChatPage),
    sweep("tombstone", (options) => tombstonePage({ ...options, horizonMs })),
  ]);
  const repaired = yield* repairUnitEmbeddings({ organizationId, horizonMs });
  const more = Array.some(feeds, (result) => result.more);

  yield* scheduling.continueSweep(organizationId).pipe(Effect.when(() => more));
  yield* finishBackfill(organizationId).pipe(Effect.when(() => !(more || backfilled)));
  yield* Effect.annotateCurrentSpan({
    "stories.sweep.organization_id": organizationId,
    "stories.sweep.changed": Number.sumAll(Array.map(feeds, ({ changed }) => changed)),
    "stories.sweep.repaired": repaired,
    "stories.sweep.more": more,
    "stories.sweep.backfilled": backfilled || !more,
  });
}, Effect.scoped);
