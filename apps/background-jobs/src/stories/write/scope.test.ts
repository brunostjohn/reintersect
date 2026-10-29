import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryCoverage } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate, StoryAudience } from "@reintersect/effect/schema";
import { Array, HashSet, Option } from "effect";
import { passScope, storyCoverage } from "#stories/write/scope";
import { StoryPass } from "#stories/write/types";

const PRIVATE = circleStoryGate("team_private");

const INNER = pairStoryGate("member_a", "member_b");

const OTHER = circleStoryGate("team_other");

const EVERYONE = circleStoryGate("team_everyone");

const WORKSPACE: StoryCoverage = { ungated: true, gates: HashSet.make(EVERYONE) };

const GATES: ReadonlyArray<StoryGate | null> = [null, EVERYONE, PRIVATE, INNER, OTHER];

const verdicts = (check: (gate: StoryGate | null) => boolean) => Array.map(GATES, check);

describe("passScope", () => {
  it("lets the audience pass cover and gather exactly what the story audience covers", () => {
    const scope = passScope({
      coverage: WORKSPACE,
      pass: StoryPass.Audience(),
      gateCovered: HashSet.make(INNER),
    });

    expect(verdicts(scope.covered)).toEqual([true, true, false, false, false]);
    expect(verdicts(scope.evidence)).toEqual([true, true, false, false, false]);
  });

  it("gathers a gate pass's evidence only from its gate and narrower gates it covers", () => {
    const scope = passScope({
      coverage: WORKSPACE,
      pass: StoryPass.Gate({ gate: PRIVATE }),
      gateCovered: HashSet.make(INNER, EVERYONE),
    });

    expect(verdicts(scope.evidence)).toEqual([false, false, true, true, false]);
    expect(verdicts(scope.covered)).toEqual([true, true, true, true, false]);
  });

  it("covers no ungated material when the audience is sealed", () => {
    const sealed: StoryCoverage = { ungated: false, gates: HashSet.make(PRIVATE) };
    const scope = passScope({
      coverage: sealed,
      pass: StoryPass.Audience(),
      gateCovered: HashSet.empty(),
    });

    expect(scope.covered(null)).toBe(false);
    expect(scope.covered(PRIVATE)).toBe(true);
  });
});

describe("storyCoverage", () => {
  it("always covers the story audience's own gate, plus what filterCovered kept", () => {
    const circle = storyCoverage({
      audience: StoryAudience.Gated({ gate: PRIVATE }),
      covered: [Option.some(INNER)],
    });
    const workspace = storyCoverage({
      audience: StoryAudience.Workspace(),
      covered: [Option.none(), Option.some(EVERYONE)],
    });

    expect(circle.ungated).toBe(false);
    expect(HashSet.toValues(circle.gates).sort()).toEqual([PRIVATE, INNER].sort());
    expect(workspace.ungated).toBe(true);
    expect(HashSet.toValues(workspace.gates)).toEqual([EVERYONE]);
  });
});
