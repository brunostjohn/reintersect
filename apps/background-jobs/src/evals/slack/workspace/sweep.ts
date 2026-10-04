import type { GroupingChannel, GroupingInput } from "@reintersect/chat-import/grouping";
import type { GoldChannel, GoldWorkspace, SweepReport } from "#evals/slack/workspace/types";
import { looksLikeFeed } from "@reintersect/chat-import/grouping";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { DAY_MS } from "#evals/slack/workspace/activity";
import {
  evidenceWindowStartMs,
  probeEvidence,
  SWEEP_PAGE_SIZE,
  sampledAuthorship,
} from "#evals/slack/workspace/evidence";

const BISECTION_STEPS = 48;

interface Timeline {
  readonly count: number;
  readonly newestMs: number;
  readonly oldestMs: number;
}

const timelineOf = ({ activity }: GoldChannel) =>
  pipe(
    Option.fromNullable(activity.newestMessageAtMs),
    Option.filter(() => activity.recentMessageCount > 0),
    Option.map((newestMs) => ({
      count: activity.recentMessageCount,
      newestMs,
      oldestMs: activity.oldestInWindowAtMs ?? newestMs,
    })),
  );

const messagesSince = (timeline: Timeline, sinceMs: number) => {
  if (timeline.newestMs <= sinceMs) return 0;
  if (timeline.oldestMs >= sinceMs) return timeline.count;

  return (timeline.count * (timeline.newestMs - sinceMs)) / (timeline.newestMs - timeline.oldestMs);
};

const totalSince = (timelines: ReadonlyArray<Timeline>, sinceMs: number) =>
  Array.reduce(timelines, 0, (sum, timeline) => sum + messagesSince(timeline, sinceMs));

interface WatermarkOptions {
  readonly timelines: ReadonlyArray<Timeline>;
  readonly budget: number;
  readonly windowStartMs: number;
  readonly nowMs: number;
}

const sweepWatermark = ({ timelines, budget, windowStartMs, nowMs }: WatermarkOptions) => {
  if (budget > 0 && totalSince(timelines, windowStartMs) <= budget) {
    return { sinceMs: windowStartMs, exhausted: true };
  }

  const [, watermarkMs] = Array.reduce(
    Array.range(1, BISECTION_STEPS),
    [windowStartMs, nowMs] as const,
    ([older, newer]) => {
      const middle = (older + newer) / 2;

      return totalSince(timelines, middle) >= budget
        ? ([middle, newer] as const)
        : ([older, middle] as const);
    },
  );

  return { sinceMs: Math.ceil(watermarkMs), exhausted: false };
};

const sweptSize = (gold: GoldChannel, sinceMs: number) =>
  Option.match(timelineOf(gold), {
    onNone: () => 0,
    onSome: (timeline) => Math.ceil(messagesSince(timeline, sinceMs)),
  });

const sweptEvidence = (gold: GoldChannel, sinceMs: number) => {
  const size = sweptSize(gold, sinceMs);

  return {
    activeDaysInWindow: null,
    newestMessageAtMs: size === 0 ? null : gold.activity.newestMessageAtMs,
    recentMessageCount: size,
    ...sampledAuthorship({ gold, size }),
    activityCoveredSinceMs: sinceMs,
  };
};

const impactOf = (channel: GroupingChannel, bots: HashSet.HashSet<string>) =>
  Array.match(channel.memberSourceIds, {
    onEmpty: () => channel.memberCount ?? 0,
    onNonEmpty: (members) => Array.filter(members, (id) => !HashSet.has(bots, id)).length,
  });

interface RankedChannel {
  readonly channel: GroupingChannel;
  readonly feedLike: boolean;
  readonly impact: number;
}

const BY_IMPACT = Order.combine(
  Order.combine(
    Order.reverse(Order.mapInput(Order.boolean, ({ feedLike }: RankedChannel) => feedLike)),
    Order.reverse(Order.mapInput(Order.number, ({ impact }: RankedChannel) => impact)),
  ),
  Order.mapInput(Order.string, ({ channel }: RankedChannel) => channel.name),
);

const probeOrder = (input: GroupingInput) => {
  const bots = HashSet.fromIterable(
    Array.filterMap(input.people, (person) =>
      Option.liftPredicate(person.sourceUserId, () => person.isBot),
    ),
  );

  return pipe(
    Array.filter(input.channels, (channel) => !channel.isArchived),
    Array.map((channel) => ({
      channel,
      feedLike: looksLikeFeed(channel),
      impact: impactOf(channel, bots),
    })),
    Array.sort(BY_IMPACT),
    Array.map(({ channel }) => channel.sourceChannelId),
  );
};

interface SweepTarget {
  readonly sourceChannelId: string;
  readonly newerMessages: number;
}

interface AlternationOptions {
  readonly targets: ReadonlyArray<SweepTarget>;
  readonly windowMessages: number;
  readonly sweepPages: number;
  readonly probeBudget: number;
}

interface Alternation {
  readonly pages: number;
  readonly probed: HashSet.HashSet<string>;
  readonly stopped: boolean;
}

const nextRequest = (
  progress: Alternation,
  { targets, windowMessages, sweepPages, probeBudget }: AlternationOptions,
) => {
  if (progress.stopped) return progress;

  const sweptMessages = progress.pages * SWEEP_PAGE_SIZE;
  const probes = HashSet.size(progress.probed);
  const exhausted = progress.pages > 0 && sweptMessages >= windowMessages;
  const target = Array.findFirst(
    targets,
    ({ sourceChannelId, newerMessages }) =>
      newerMessages >= sweptMessages && !HashSet.has(progress.probed, sourceChannelId),
  );

  if (exhausted || Option.isNone(target)) return { ...progress, stopped: true };
  if (progress.pages < sweepPages && (progress.pages <= probes || probes >= probeBudget)) {
    return { ...progress, pages: progress.pages + 1 };
  }
  if (probes >= probeBudget) return { ...progress, stopped: true };

  return { ...progress, probed: HashSet.add(progress.probed, target.value.sourceChannelId) };
};

const alternate = (options: AlternationOptions) =>
  Array.reduce(
    Array.range(0, options.sweepPages + options.probeBudget),
    { pages: 0, probed: HashSet.empty<string>(), stopped: false },
    (progress: Alternation) => nextRequest(progress, options),
  );

interface SampleRevealOptions {
  readonly input: GroupingInput;
  readonly gold: GoldWorkspace;
  readonly sweepPages: number;
  readonly probeBudget: number;
}

export const revealSample = ({ input, gold, sweepPages, probeBudget }: SampleRevealOptions) => {
  const windowStartMs = evidenceWindowStartMs(input);
  const timelineById = HashMap.fromIterable(
    Array.filterMap(input.channels, ({ sourceChannelId }) =>
      Option.map(
        Option.flatMap(Record.get(gold, sourceChannelId), timelineOf),
        (timeline) => [sourceChannelId, timeline] as const,
      ),
    ),
  );
  const timelines = Array.fromIterable(HashMap.values(timelineById));
  const { pages, probed } = alternate({
    targets: Array.map(probeOrder(input), (sourceChannelId) => ({
      sourceChannelId,
      newerMessages: Option.match(HashMap.get(timelineById, sourceChannelId), {
        onNone: () => Number.POSITIVE_INFINITY,
        onSome: ({ newestMs }) => totalSince(timelines, newestMs),
      }),
    })),
    windowMessages: totalSince(timelines, windowStartMs),
    sweepPages,
    probeBudget,
  });
  const { sinceMs, exhausted } = sweepWatermark({
    timelines,
    budget: pages * SWEEP_PAGE_SIZE,
    windowStartMs,
    nowMs: input.nowMs,
  });

  const channels = Array.map(input.channels, (channel) =>
    Option.match(Record.get(gold, channel.sourceChannelId), {
      onNone: () => channel,
      onSome: (known) =>
        HashSet.has(probed, channel.sourceChannelId)
          ? { ...channel, ...probeEvidence(known, windowStartMs) }
          : { ...channel, ...sweptEvidence(known, sinceMs) },
    }),
  );
  const sweep: SweepReport = {
    pages,
    coveredSinceMs: sinceMs,
    coveredDays: (input.nowMs - sinceMs) / DAY_MS,
    exhausted,
    reached: Array.filter(timelines, ({ newestMs }) => newestMs > sinceMs).length,
    probed: HashSet.size(probed),
  };

  return { input: { ...input, channels }, sweep };
};
