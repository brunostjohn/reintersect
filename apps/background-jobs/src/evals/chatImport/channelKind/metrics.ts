import type { ChannelKindRun, ChannelResult } from "#evals/chatImport/channelKind/types";
import { Array, Option, pipe, Record } from "effect";

export const ACCURACY_FLOOR = 0.95;

export const POSTS_PRECISION_FLOOR = 0.95;

const ratio = (part: number, whole: number) => (whole === 0 ? null : part / whole);

const correct = ({ kind, expected }: ChannelResult) => kind === expected;

export interface KindScore {
  readonly channels: number;
  readonly correct: number;
  readonly accuracy: number | null;
  readonly postsPrecision: number | null;
  readonly postsRecall: number | null;
  readonly falsePosts: ReadonlyArray<string>;
  readonly missedPosts: ReadonlyArray<string>;
}

export const scoreChannels = (channels: ReadonlyArray<ChannelResult>): KindScore => {
  const saidPosts = Array.filter(channels, ({ kind }) => kind === "posts");
  const arePosts = Array.filter(channels, ({ expected }) => expected === "posts");
  const right = Array.filter(channels, correct);

  return {
    channels: channels.length,
    correct: right.length,
    accuracy: ratio(right.length, channels.length),
    postsPrecision: ratio(Array.filter(saidPosts, correct).length, saidPosts.length),
    postsRecall: ratio(Array.filter(arePosts, correct).length, arePosts.length),
    falsePosts: Array.map(
      Array.filter(saidPosts, (channel) => !correct(channel)),
      ({ id }) => id,
    ),
    missedPosts: Array.map(
      Array.filter(arePosts, (channel) => !correct(channel)),
      ({ id }) => id,
    ),
  };
};

export const gated = (channels: ReadonlyArray<ChannelResult>) =>
  Array.filter(channels, ({ hard }) => !hard);

export const bySource = (channels: ReadonlyArray<ChannelResult>) =>
  pipe(
    Array.groupBy(channels, ({ source }) => source),
    Record.map((group) => ({
      channels: group.length,
      correct: Array.filter(group, correct).length,
    })),
  );

export const pooled = (runs: ReadonlyArray<ChannelKindRun>) =>
  Array.flatMap(runs, ({ channels }) => channels);

export const unanswered = (runs: ReadonlyArray<ChannelKindRun>) =>
  Array.filter(pooled(runs), ({ asked, answered }) => asked && !answered).length;

export const totalCostUsd = (runs: ReadonlyArray<ChannelKindRun>) =>
  Array.reduce(runs, 0, (total, { costUsd }) => total + (costUsd ?? 0));

export const ruleGateFailures = (channels: ReadonlyArray<ChannelResult>) => {
  const decided = Array.filter(gated(channels), ({ asked }) => !asked);
  const score = scoreChannels(decided);

  return Array.getSomes([
    Option.liftPredicate(
      `the rules got ${score.channels - score.correct} of ${score.channels} channels wrong without asking the model`,
      () => score.correct !== score.channels,
    ),
  ]);
};

export const runGateFailures = (runs: ReadonlyArray<ChannelKindRun>) => {
  const score = scoreChannels(gated(pooled(runs)));
  const silent = unanswered(runs);
  const askedCount = Array.filter(pooled(runs), ({ asked }) => asked).length;

  return Array.getSomes([
    Option.liftPredicate(`${silent} asked channels got no answer from the model`, () => silent > 0),
    Option.liftPredicate("no channel was asked, so nothing was measured", () => askedCount === 0),
    Option.liftPredicate(
      `accuracy ${score.accuracy ?? "n/a"} is below ${ACCURACY_FLOOR}`,
      () => (score.accuracy ?? 0) < ACCURACY_FLOOR,
    ),
    Option.liftPredicate(
      `conversations-only precision ${score.postsPrecision ?? "n/a"} is below ${POSTS_PRECISION_FLOOR}`,
      () => (score.postsPrecision ?? 0) < POSTS_PRECISION_FLOOR,
    ),
  ]);
};
