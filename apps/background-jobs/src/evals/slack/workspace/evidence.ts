import type { GroupingChannel, GroupingInput } from "@reintersect/slack-export/grouping";
import type { GoldChannel } from "#evals/slack/workspace/types";
import { Array, Duration, HashSet } from "effect";
import { DAY_MS } from "#evals/slack/workspace/activity";
import { createPrng } from "#evals/slack/workspace/prng";
import {
  SLACK_ACTIVITY_PROBE_SAMPLE_SIZE,
  SLACK_ACTIVITY_SEARCH_PACE,
  SLACK_ACTIVITY_SWEEP_GRACE,
  SLACK_ACTIVITY_SWEEP_PAGE_SIZE,
} from "#slackImport/constants";

export const DEFAULT_SWEEP_PAGES = 60;

export const DEFAULT_PROBE_BUDGET = 120;

export const SWEEP_PAGE_SIZE = SLACK_ACTIVITY_SWEEP_PAGE_SIZE;

export const PROBE_SAMPLE_SIZE = SLACK_ACTIVITY_PROBE_SAMPLE_SIZE;

const MEMBER_FETCHES_PER_MINUTE = 100;

const UINT32_RANGE = 2 ** 32;

const SAMPLE_STREAM_SPREAD = 65_537;

export const scaledSweepBudget = (channelCount: number) => {
  const memberFetch = Duration.minutes(channelCount / MEMBER_FETCHES_PER_MINUTE);
  const timeBox = Duration.sum(memberFetch, SLACK_ACTIVITY_SWEEP_GRACE);
  const requests = Math.floor(
    Duration.toMillis(timeBox) / Duration.toMillis(SLACK_ACTIVITY_SEARCH_PACE),
  );

  return { sweepPages: Math.ceil(requests / 2), probeBudget: Math.floor(requests / 2) };
};

type ChannelEvidence = Pick<
  GroupingChannel,
  | "activeDaysInWindow"
  | "newestMessageAtMs"
  | "recentMessageCount"
  | "sampledMessageCount"
  | "botMessageCount"
  | "humanAuthorCount"
  | "botNames"
  | "activityCoveredSinceMs"
>;

export const HIDDEN_EVIDENCE: ChannelEvidence = {
  activeDaysInWindow: null,
  newestMessageAtMs: null,
  recentMessageCount: null,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
};

export const evidenceWindowStartMs = (input: Pick<GroupingInput, "nowMs" | "windowDays">) =>
  input.nowMs - input.windowDays * DAY_MS;

interface SampleOptions {
  readonly gold: GoldChannel;
  readonly size: number;
}

interface DrawnMessages {
  readonly bots: number;
  readonly humanAuthors: HashSet.HashSet<number>;
}

const NOTHING_DRAWN: DrawnMessages = { bots: 0, humanAuthors: HashSet.empty() };

const channelPrng = ({ activity, authorship }: GoldChannel) =>
  createPrng(
    (activity.newestMessageAtMs ?? 0) % UINT32_RANGE,
    activity.recentMessageCount * SAMPLE_STREAM_SPREAD + authorship.botMessageCount,
  );

const drawNewest = ({ gold, size }: SampleOptions) => {
  const prng = channelPrng(gold);
  const messages = gold.activity.recentMessageCount;
  const { botMessageCount, humanAuthorCount } = gold.authorship;

  return Array.reduce(Array.range(1, size), NOTHING_DRAWN, (drawn, position) => {
    const undrawn = messages - position + 1;
    const isBot = prng.float() * undrawn < botMessageCount - drawn.bots;

    return isBot
      ? { ...drawn, bots: drawn.bots + 1 }
      : { ...drawn, humanAuthors: HashSet.add(drawn.humanAuthors, prng.int(1, humanAuthorCount)) };
  });
};

export const sampledAuthorship = ({ gold, size }: SampleOptions) => {
  const messages = gold.activity.recentMessageCount;
  const { botMessageCount, humanAuthorCount, botNames } = gold.authorship;

  if (size === 0) {
    return { sampledMessageCount: 0, botMessageCount: 0, humanAuthorCount: 0, botNames: [] };
  }
  if (size >= messages) {
    return { sampledMessageCount: size, botMessageCount, humanAuthorCount, botNames };
  }

  const { bots, humanAuthors } = drawNewest({ gold, size });

  return {
    sampledMessageCount: size,
    botMessageCount: bots,
    humanAuthorCount: Math.min(humanAuthorCount, HashSet.size(humanAuthors)),
    botNames: bots > 0 ? botNames : [],
  };
};

export const exportEvidence = (gold: GoldChannel, windowStartMs: number) => ({
  activeDaysInWindow: gold.activity.activeDaysInWindow,
  newestMessageAtMs: gold.activity.newestMessageAtMs,
  recentMessageCount: gold.activity.recentMessageCount,
  ...sampledAuthorship({ gold, size: gold.activity.recentMessageCount }),
  activityCoveredSinceMs: windowStartMs,
});

export const probeEvidence = (gold: GoldChannel, windowStartMs: number) => {
  const messages = gold.activity.recentMessageCount;

  return {
    activeDaysInWindow: null,
    newestMessageAtMs: messages === 0 ? null : gold.activity.newestMessageAtMs,
    recentMessageCount: messages,
    ...sampledAuthorship({ gold, size: Math.min(PROBE_SAMPLE_SIZE, messages) }),
    activityCoveredSinceMs: windowStartMs,
  };
};
