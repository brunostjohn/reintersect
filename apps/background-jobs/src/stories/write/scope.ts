import type { StoryBlockRegion, StoryBlockView, StoryCoverage } from "#stories/write/types";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { filterCovered } from "#stories/access/covers";
import { storyPassGate, storyPassGates } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";

export interface StoryCoverageOptions {
  readonly audience: StoryAudience;
  readonly covered: ReadonlyArray<Option.Option<StoryGate>>;
}

export const storyCoverage = ({ audience, covered }: StoryCoverageOptions) => ({
  ungated: Array.some(covered, Option.isNone),
  gates: HashSet.fromIterable([
    ...Array.getSomes(covered),
    ...StoryAudience.$match(audience, {
      Workspace: () => Array.empty<StoryGate>(),
      Gated: ({ gate }) => [gate],
    }),
  ]),
});

export const audienceCovers = (coverage: StoryCoverage, gate: StoryGate | null) =>
  gate === null ? coverage.ungated : HashSet.has(coverage.gates, gate);

export const passOwns = (pass: StoryPass, gate: StoryGate | null) =>
  StoryPass.$is("Audience")(pass) || (gate !== null && Array.contains(storyPassGates(pass), gate));

export const passWrites = (pass: StoryPass, gate: StoryGate | null) =>
  StoryPass.$is("Audience")(pass) ? gate === null : passOwns(pass, gate);

const TOLD_REGIONS: ReadonlyArray<StoryBlockRegion> = ["now", "history", "body"];

export const alreadyTold = (pass: StoryPass, block: StoryBlockView) =>
  !(StoryPass.$is("Audience")(pass) || passOwns(pass, block.gate)) &&
  Array.contains(TOLD_REGIONS, block.region);

export interface PassScopeOptions {
  readonly coverage: StoryCoverage;
  readonly pass: StoryPass;
  readonly gateCovered: HashSet.HashSet<StoryGate>;
}

export const passScope = ({ coverage, pass, gateCovered }: PassScopeOptions) => {
  const audience = (gate: StoryGate | null) => audienceCovers(coverage, gate);

  const narrower = (gate: StoryGate | null) =>
    gate !== null && (passOwns(pass, gate) || (HashSet.has(gateCovered, gate) && !audience(gate)));

  return StoryPass.$is("Audience")(pass)
    ? { covered: audience, evidence: audience }
    : {
        covered: (gate: StoryGate | null) => audience(gate) || narrower(gate),
        evidence: narrower,
      };
};

export interface LoadPassScopeOptions {
  readonly organizationId: string;
  readonly pass: StoryPass;
  readonly coverage: StoryCoverage;
  readonly candidateGates: ReadonlyArray<StoryGate>;
}

export const loadPassScope = Effect.fn("stories.write.loadPassScope")(function* ({
  organizationId,
  pass,
  coverage,
  candidateGates,
}: LoadPassScopeOptions) {
  const gateCovered = yield* Option.match(Option.fromNullable(storyPassGate(pass)), {
    onNone: () => Effect.succeed(Array.empty<Option.Option<StoryGate>>()),
    onSome: (lead) =>
      filterCovered({
        organizationId,
        audience: StoryAudience.Gated({ gate: lead }),
        gates: Array.map(candidateGates, (candidate) => Option.some(candidate)),
      }),
  });

  return passScope({
    coverage,
    pass,
    gateCovered: HashSet.fromIterable(Array.getSomes(gateCovered)),
  });
});
