import type { MemoryScope, MemoryScopeCircle } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Cache, Effect, HashSet } from "effect";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { connectedCircleIds } from "#services/connectedCircles";
import { ECHO_FLAG_CACHE_CAPACITY, LIVE_MEMORY_REACH_TTL } from "./constants";

export interface LiveMemoryReach {
  readonly connected: boolean;
  readonly publicScopes: ReadonlyArray<MemoryScopeCircle>;
}

export interface LiveMemoryCircle {
  readonly organizationId: string;
  readonly teamId: string;
}

export const CIRCLE_ONLY_MEMORY_REACH: LiveMemoryReach = { connected: true, publicScopes: [] };

export const loadLiveMemoryReach = Effect.fn("calls.live.memoryReach")(function* (teamId: string) {
  const db = yield* PrismaService;

  const team = yield* db.team.findUnique({ where: { id: teamId }, select: { orgId: true } });

  if (team === null) return CIRCLE_ONLY_MEMORY_REACH;

  const connected = HashSet.has(yield* connectedCircleIds([teamId]), teamId);
  const publicScopes = yield* publicCircleMemoryScopes({
    organizationId: team.orgId,
    circleId: teamId,
    connected,
  });

  return { connected, publicScopes } satisfies LiveMemoryReach;
});

export const liveMemoryReachCache = Cache.make({
  capacity: ECHO_FLAG_CACHE_CAPACITY,
  timeToLive: LIVE_MEMORY_REACH_TTL,
  lookup: (teamId: string) =>
    loadLiveMemoryReach(teamId).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Reading only the circle's memory for a live call", {
          teamId,
          cause,
        }).pipe(Effect.as(CIRCLE_ONLY_MEMORY_REACH)),
      ),
    ),
});

export const liveOwnScopes = (
  { organizationId, teamId }: LiveMemoryCircle,
  { connected }: LiveMemoryReach,
) => {
  const circle: MemoryScope = { kind: "circle", organizationId, teamId };
  const workspace: MemoryScope = { kind: "workspace", organizationId };

  return connected ? [circle] : [circle, workspace];
};

export const liveReadableScopes = (circle: LiveMemoryCircle, reach: LiveMemoryReach) => [
  ...liveOwnScopes(circle, reach),
  ...reach.publicScopes,
];

export const liveReadableCircleIds = (teamId: string, { publicScopes }: LiveMemoryReach) => [
  teamId,
  ...Array.map(publicScopes, (scope) => scope.teamId),
];
