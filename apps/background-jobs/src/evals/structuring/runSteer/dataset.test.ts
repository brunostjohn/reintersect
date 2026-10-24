import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { runSteerBalance, runSteerDatasetIssues } from "#evals/structuring/runSteer/dataset";
import { RUN_STEER_FIXTURES } from "#evals/structuring/runSteer/fixtures";

describe("run steer fixtures", () => {
  it("is a balanced, labelled set with teammates as well as owners", () => {
    expect(runSteerDatasetIssues(RUN_STEER_FIXTURES)).toEqual([]);
    expect(runSteerBalance(RUN_STEER_FIXTURES)).toMatchObject({ fixtures: 14, steers: 8 });
  });

  it("flags a fixture whose starter flag disagrees with the run", () => {
    const mislabelled = Array.map(Array.take(RUN_STEER_FIXTURES, 1), (fixture) => ({
      ...fixture,
      id: "mislabelled",
      message: { ...fixture.message, author: "Maya", startedTheRun: true },
    }));

    expect(mislabelled).toHaveLength(1);
    expect(runSteerDatasetIssues([...RUN_STEER_FIXTURES, ...mislabelled])).toContain(
      "mislabelled: startedTheRun disagrees with the run's starter",
    );
  });
});
