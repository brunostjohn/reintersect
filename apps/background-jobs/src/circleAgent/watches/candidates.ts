import type { WatchCandidate } from "./types.ts";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import { WATCH_ASKS_PER_SWEEP } from "./config.ts";

export interface SelectWatchCandidatesOptions {
  readonly searched: ReadonlyArray<WatchCandidate>;
  readonly retries: ReadonlyArray<WatchCandidate>;
  readonly alreadyHit: HashSet.HashSet<string>;
  readonly livePosts: HashMap.HashMap<string, string>;
  readonly audience: HashSet.HashSet<string>;
}

export const selectWatchCandidates = ({
  searched,
  retries,
  alreadyHit,
  livePosts,
  audience,
}: SelectWatchCandidatesOptions) => {
  const pool = Array.appendAll(
    retries,
    Array.filter(searched, ({ postId }) => !HashSet.has(alreadyHit, postId)),
  );
  const live = pipe(
    pool,
    Array.filterMap((candidate) =>
      Option.map(HashMap.get(livePosts, candidate.postId), (teamId) => ({ ...candidate, teamId })),
    ),
  );
  const [outsideAudience, inAudience] = Array.partition(live, ({ teamId }) =>
    HashSet.has(audience, teamId),
  );

  return {
    asked: Array.take(inAudience, WATCH_ASKS_PER_SWEEP),
    outsideAudience: outsideAudience.length,
    overCap: Math.max(0, inAudience.length - WATCH_ASKS_PER_SWEEP),
    gone: pool.length - live.length,
  };
};
