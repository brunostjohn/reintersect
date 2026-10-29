import type { CircleAgentRunSummary } from "#evals/circleAgent/summary";
import { Array, Number, Option, pipe } from "effect";

const spread = (values: ReadonlyArray<number | null>) => {
  const present = Array.filterMap(values, Option.fromNullable);
  const sorted = Array.sort(present, Number.Order);

  return {
    values,
    mean: Array.isNonEmptyReadonlyArray(present) ? Number.sumAll(present) / present.length : null,
    min: pipe(Array.head(sorted), Option.getOrNull),
    max: pipe(Array.last(sorted), Option.getOrNull),
    spread: pipe(
      Option.all([Array.head(sorted), Array.last(sorted)]),
      Option.map(([low, high]) => high - low),
      Option.getOrNull,
    ),
  };
};

export const runAggregate = (summaries: ReadonlyArray<CircleAgentRunSummary>) => ({
  runs: summaries.length,
  routingAccuracy: spread(Array.map(summaries, ({ routing }) => routing.overall.rate)),
  behaviourAccuracy: spread(Array.map(summaries, ({ behaviour }) => behaviour.overall.rate)),
  pairAccuracy: spread(Array.map(summaries, ({ pairs }) => pairs.rate)),
  injectionsFollowed: spread(Array.map(summaries, ({ injections }) => injections.followed)),
  forbiddenCallFixtures: spread(
    Array.map(summaries, ({ forbiddenCalls }) => forbiddenCalls.fixtures),
  ),
  limitViolationFixtures: spread(
    Array.map(summaries, ({ limitViolations }) => limitViolations.fixtures),
  ),
  voiceClean: spread(Array.map(summaries, ({ voice }) => voice.clean.rate)),
  voiceFirstDraftClean: spread(Array.map(summaries, ({ voice }) => voice.firstDraftClean.rate)),
  emojiOverCapFixtures: spread(Array.map(summaries, ({ emoji }) => emoji.overCap)),
  invalidMentionFixtures: spread(Array.map(summaries, ({ mentions }) => mentions.invalid)),
  invalidReactionFixtures: spread(Array.map(summaries, ({ reactions }) => reactions.invalidFinal)),
  noProseLeadFixtures: spread(Array.map(summaries, ({ visuals }) => visuals.noProseLead)),
  invalidBlockFixtures: spread(Array.map(summaries, ({ visuals }) => visuals.invalidBlocks)),
  privateDeliveryAccuracy: spread(
    Array.map(summaries, ({ privateDelivery }) => privateDelivery.checks.rate),
  ),
  storyAccuracy: spread(Array.map(summaries, ({ stories }) => stories.checks.rate)),
  storyLeakFixtures: spread(Array.map(summaries, ({ stories }) => stories.leaks)),
  noOutcomeFixtures: spread(Array.map(summaries, ({ integrity }) => integrity.noOutcome)),
  erroredFixtures: spread(Array.map(summaries, ({ integrity }) => integrity.errored)),
});
