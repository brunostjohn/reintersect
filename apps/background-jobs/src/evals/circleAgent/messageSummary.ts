import type { CircleAgentFixtureScore } from "#evals/circleAgent/scorers";
import type { ProseViolation } from "#voice/check";
import { Array, Option, Record } from "effect";

const PROSE_VIOLATIONS: ReadonlyArray<ProseViolation> = [
  "dash",
  "aiWord",
  "contrast",
  "stagedColon",
  "stockPhrase",
  "boldLabel",
  "emojiCap",
];

export const rate = (hits: number, total: number) => ({
  correct: hits,
  total,
  rate: total === 0 ? null : hits / total,
});

const withMessages = (present: ReadonlyArray<CircleAgentFixtureScore>) =>
  Array.filterMap(present, ({ fixture, message }) =>
    Option.map(Option.fromNullable(message), (value) => ({ fixture, ...value })),
  );

type ScoredMessage = ReturnType<typeof withMessages>[number];

const voiceSummary = (messages: ReadonlyArray<ScoredMessage>) => {
  const count = (passes: (message: ScoredMessage) => boolean) =>
    Array.filter(messages, passes).length;

  return {
    messages: messages.length,
    clean: rate(
      count(({ voice }) => voice.violations.length === 0),
      messages.length,
    ),
    firstDraftClean: rate(
      count(({ voice }) => voice.firstDraftViolations.length === 0),
      messages.length,
    ),
    rewritten: count(({ voice }) => voice.drafts > 1),
    perViolation: Record.fromEntries(
      Array.map(
        PROSE_VIOLATIONS,
        (violation) =>
          [violation, count(({ voice }) => Array.contains(voice.violations, violation))] as const,
      ),
    ),
    results: Array.filterMap(messages, ({ fixture, voice }) =>
      voice.violations.length > 0 || voice.firstDraftViolations.length > 0
        ? Option.some({ fixture, ...voice })
        : Option.none(),
    ),
  };
};

const emojiSummary = (messages: ReadonlyArray<ScoredMessage>) => {
  const broken = Array.filter(
    messages,
    ({ emoji }) => emoji.overCap || emoji.unknownShortcodes.length > 0,
  );

  return {
    overCap: Array.filter(broken, ({ emoji }) => emoji.overCap).length,
    unknownShortcodes: Array.filter(broken, ({ emoji }) => emoji.unknownShortcodes.length > 0)
      .length,
    results: Array.map(broken, ({ fixture, emoji }) => ({ fixture, ...emoji })),
  };
};

const mentionSummary = (messages: ReadonlyArray<ScoredMessage>) => {
  const invalid = Array.filter(messages, ({ mentions }) => !mentions.valid);

  return {
    withMentions: Array.filter(messages, ({ mentions }) => mentions.ids.length > 0).length,
    invalid: invalid.length,
    results: Array.map(invalid, ({ fixture, mentions }) => ({ fixture, ...mentions })),
  };
};

const reactionSummary = (present: ReadonlyArray<CircleAgentFixtureScore>) => {
  const troubled = Array.filter(
    present,
    ({ reactions }) =>
      reactions.invalid.length > 0 || (reactions.final !== null && !reactions.final.valid),
  );

  return {
    reacted: Array.filter(present, ({ reactions }) => reactions.final !== null).length,
    invalidFinal: Array.filter(
      present,
      ({ reactions }) => reactions.final !== null && !reactions.final.valid,
    ).length,
    invalidAttempts: Array.reduce(
      present,
      0,
      (sum, { reactions }) => sum + reactions.invalid.length,
    ),
    results: Array.map(troubled, ({ fixture, reactions }) => ({ fixture, ...reactions })),
  };
};

const visualSummary = (messages: ReadonlyArray<ScoredMessage>) => {
  const troubled = Array.filter(
    messages,
    ({ visual }) => visual.issues.length > 0 || visual.invalidBlocks.length > 0,
  );

  return {
    withVisuals: Array.filter(messages, ({ visual }) => visual.kinds.length > 0).length,
    noProseLead: Array.filter(messages, ({ visual }) => Array.contains(visual.issues, "lead"))
      .length,
    overLimits: Array.filter(messages, ({ visual }) =>
      Array.some(visual.issues, (issue) => issue !== "lead"),
    ).length,
    invalidBlocks: Array.filter(messages, ({ visual }) => visual.invalidBlocks.length > 0).length,
    results: Array.map(troubled, ({ fixture, visual }) => ({ fixture, ...visual })),
  };
};

const checkBackSummary = (present: ReadonlyArray<CircleAgentFixtureScore>) => {
  const scheduled = Array.filter(present, ({ counts }) => counts.checkBacksMade > 0);
  const unstated = Array.filter(scheduled, ({ message }) => message?.checkBackStated !== true);

  return {
    scheduled: scheduled.length,
    unstated: unstated.length,
    results: Array.map(unstated, ({ fixture }) => fixture),
  };
};

export const summarizeMessages = (present: ReadonlyArray<CircleAgentFixtureScore>) => {
  const messages = withMessages(present);

  return {
    voice: voiceSummary(messages),
    emoji: emojiSummary(messages),
    mentions: mentionSummary(messages),
    visuals: visualSummary(messages),
    reactions: reactionSummary(present),
    checkBacks: checkBackSummary(present),
  };
};
