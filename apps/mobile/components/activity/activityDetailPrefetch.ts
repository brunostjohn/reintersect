import type { PrefetchPriority, PreloadHandle, Zero } from "@/lib/prefetch/types";
import type { ActivityEntry } from "./types";
import { getCircleMembersCountQuery, queries } from "@reintersect/zero";
import { Match } from "effect";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import {
  appStreamEventsQuery,
  appStreamLatestQuery,
  chatMessageAnchor,
  circleDecidedQuery,
  circleRecentQuery,
} from "./activityDetailQueries";

interface DetailPreloadOptions {
  readonly zero: Zero;
  readonly entry: ActivityEntry;
  readonly priority: PrefetchPriority;
}

export const preloadDetailSheet = ({
  zero,
  entry,
  priority,
}: DetailPreloadOptions): ReadonlyArray<PreloadHandle> => {
  const options = { ttl: PREFETCH_TTL[priority] };
  const { circle, subjectId } = entry;

  return Match.value(entry.subjectKind).pipe(
    Match.when("call", () => [
      zero.preload(queries.calls.byId({ callId: subjectId }), options),
      ...(circle?.chat ? [zero.preload(chatMessageAnchor(circle.id, subjectId), options)] : []),
    ]),
    Match.when("integration", () => [
      zero.preload(queries.integrations.workspaceIntegrations({}), options),
    ]),
    Match.when("appStream", () =>
      circle === null
        ? []
        : [
            zero.preload(queries.appStreams.forCircle({ teamId: circle.id }), options),
            zero.preload(appStreamLatestQuery(circle.id, subjectId), options),
            zero.preload(appStreamEventsQuery(circle.id, subjectId), options),
          ],
    ),
    Match.when("circle", () => [
      zero.preload(queries.circles.byId({ circleId: subjectId }), options),
      zero.preload(circleRecentQuery(subjectId), options),
      zero.preload(circleDecidedQuery(subjectId), options),
      ...(circle === null
        ? []
        : [zero.preload(getCircleMembersCountQuery({ circleSlug: circle.slug }), options)]),
    ]),
    Match.when("moveRequest", () => [
      zero.preload(queries.dmExtras.moveRequest({ id: subjectId }), options),
    ]),
    Match.orElse(() => []),
  );
};
