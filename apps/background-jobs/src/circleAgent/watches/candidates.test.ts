import type { WatchCandidate } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, HashSet } from "effect";
import { selectWatchCandidates } from "./candidates.ts";

const candidate = (postId: string, teamId = "circle-near"): WatchCandidate => ({
  watchId: "watch-1",
  postId,
  teamId,
  messageIds: [],
  searchScore: 0.8,
});

const LIVE_POSTS = HashMap.fromIterable<string, string>([
  ["retry", "circle-near"],
  ["seen", "circle-near"],
  ["far", "circle-far"],
  ["near-1", "circle-near"],
  ["near-2", "circle-near"],
  ["near-3", "circle-near"],
  ["near-4", "circle-near"],
]);

const AUDIENCE = HashSet.fromIterable(["circle-near"]);

describe("selectWatchCandidates", () => {
  it("drops seen and deleted conversations, skips circles outside the audience and caps at three", () => {
    const selection = selectWatchCandidates({
      searched: [
        candidate("seen"),
        candidate("far", "circle-far"),
        candidate("deleted"),
        candidate("near-1"),
        candidate("near-2"),
        candidate("near-3"),
        candidate("near-4"),
      ],
      retries: [candidate("retry")],
      alreadyHit: HashSet.fromIterable(["seen", "retry"]),
      livePosts: LIVE_POSTS,
      audience: AUDIENCE,
    });

    expect(Array.map(selection.asked, ({ postId }) => postId)).toStrictEqual([
      "retry",
      "near-1",
      "near-2",
    ]);
    expect(selection.outsideAudience).toBe(1);
    expect(selection.overCap).toBe(2);
    expect(selection.gone).toBe(1);
  });

  it("uses the conversation's circle from the database, not the search index", () => {
    const selection = selectWatchCandidates({
      searched: [candidate("far", "circle-near")],
      retries: [],
      alreadyHit: HashSet.empty(),
      livePosts: LIVE_POSTS,
      audience: AUDIENCE,
    });

    expect(selection.asked).toStrictEqual([]);
    expect(selection.outsideAudience).toBe(1);
  });
});
