import { HashSet } from "effect";
import { describe, expect, it } from "vitest";
import { tokenJaccard } from "./similarity";

describe("tokenJaccard", () => {
  it("matches set union/intersection scores for every pair of small token sets", () => {
    const tokens = ["billing", "railway", "team", "memory", "2026"];
    const sets = tokens
      .reduce<ReadonlyArray<ReadonlyArray<string>>>(
        (subsets, token) => subsets.flatMap((subset) => [subset, [...subset, token]]),
        [[]],
      )
      .map(HashSet.fromIterable);

    sets.forEach((left) => {
      sets.forEach((right) => {
        const union = HashSet.size(HashSet.union(left, right));
        const expected = union === 0 ? 0 : HashSet.size(HashSet.intersection(left, right)) / union;

        expect(tokenJaccard(left, right)).toBe(expected);
      });
    });
  });
});
