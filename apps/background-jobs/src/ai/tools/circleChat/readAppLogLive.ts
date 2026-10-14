import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { ReadAppLog } from "./readAppLog";
import { getCirclePermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import { appLogEvent, loadAppLog } from "./appLogRows";
import { circleUnavailable, findCircleOrCurrent, readableChat } from "./circleAccess";
import { READ_APP_LOG_DEFAULT_LIMIT } from "./readAppLog";

const SHARED_ONLY_GUIDANCE =
  "The Apps log stays inside this workspace, so it can't be read while answering where another workspace reads along.";

const NO_CIRCLE_GUIDANCE =
  "Say which circle: pass circleId from GetCircles or a SearchReintersect result.";

export const ReadAppLogLive = Effect.fn("ai.ReadAppLogLive")(function* ({
  circleId,
  appStreamId,
  since,
  cursor,
  limit,
}: Tool.Parameters<typeof ReadAppLog>): EffectToolFn<typeof ReadAppLog> {
  const { circleWhere, sharedOnly } = yield* readableChat;

  if (sharedOnly) return yield* circleUnavailable(SHARED_ONLY_GUIDANCE);

  const circle = yield* findCircleOrCurrent({
    circleId: Option.fromNullable(circleId),
    circleWhere,
    missing: NO_CIRCLE_GUIDANCE,
  });
  const page = yield* withSafeToolFailure(
    loadAppLog({
      circleId: circle.id,
      appStreamId: Option.fromNullable(appStreamId),
      since: Option.fromNullable(since),
      cursor: Option.fromNullable(cursor),
      limit: limit ?? READ_APP_LOG_DEFAULT_LIMIT,
    }),
  );
  const events = yield* withSafeToolFailure(
    Effect.forEach(page.rows, (row) => appLogEvent(row, circle)),
  );

  yield* Effect.annotateCurrentSpan({
    "app_log.read_events": events.length,
    "app_log.filtered": appStreamId !== undefined,
  });

  return {
    circle: {
      id: circle.id,
      name: circle.name,
      slug: circle.slug,
      url: getCirclePermalink({ origin: appUrl, teamSlug: circle.slug }),
    },
    apps: page.apps,
    events,
    ...Option.match(
      Option.filter(Array.last(page.rows), () => page.more),
      { onNone: () => ({}), onSome: ({ id }) => ({ nextCursor: id }) },
    ),
  };
});
