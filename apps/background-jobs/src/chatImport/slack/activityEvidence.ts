import type { SlackMessageSearch, SlackSearchMatch } from "@reintersect/effect/services";
import type { ActivitySample } from "#chatImport/activityEvidence";
import { classifyMessage, isBotMessage } from "@reintersect/slack-export";
import { Array, DateTime, Duration, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { EMPTY_ACTIVITY_SUMMARY, summarizeActivity } from "#chatImport/activityEvidence";

export type { ChannelActivityEvidence } from "#chatImport/activityEvidence";
export { writeActivityEvidence } from "#chatImport/activityEvidence";

export interface ActivityWindow {
  readonly nowMs: number;
  readonly startMs: number;
  readonly after: string;
}

type ExportMessage = Parameters<typeof isBotMessage>[0];

export const DAY_MS = Duration.toMillis(Duration.days(1));

const AFTER_DATE_TIMEZONE_SLACK_MS = 2 * DAY_MS;

export const activityWindow = (nowMs: number, windowDays: number) => {
  const startMs = nowMs - windowDays * DAY_MS;

  return {
    nowMs,
    startMs,
    after: DateTime.formatIsoDateUtc(DateTime.unsafeMake(startMs - AFTER_DATE_TIMEZONE_SLACK_MS)),
  };
};

export const slackTsMs = (ts: string) =>
  Schema.decodeUnknownOption(Schema.NumberFromString)(ts).pipe(
    Option.map((seconds) => Math.floor(seconds * 1000)),
  );

export const isBotMatch = (match: SlackSearchMatch, botUserIds: HashSet.HashSet<string>) =>
  Option.contains(match.subtype, "bot_message") ||
  Option.isSome(match.botId) ||
  Option.match(match.userId, {
    onNone: () => true,
    onSome: (userId) => HashSet.has(botUserIds, userId),
  });

interface SampleOptions<A> {
  readonly source: A;
  readonly sourceChannelId: string;
  readonly botUserIds: HashSet.HashSet<string>;
}

const matchSample = ({ source, sourceChannelId, botUserIds }: SampleOptions<SlackSearchMatch>) =>
  Option.map(slackTsMs(source.ts), (atMs) => {
    const isBot = isBotMatch(source, botUserIds);

    return {
      sourceChannelId,
      atMs,
      isBot,
      authorId: source.userId,
      botName: Option.filter(source.username, () => isBot),
    } satisfies ActivitySample;
  });

const exportSample = ({ source, sourceChannelId, botUserIds }: SampleOptions<ExportMessage>) =>
  pipe(
    classifyMessage(source, { keepBots: true }),
    Option.flatMap(() => slackTsMs(source.ts)),
    Option.map((atMs) => {
      const authorId = Option.fromNullable(source.user).pipe(Option.filter((id) => id.length > 0));
      const isBot =
        isBotMessage(source) ||
        Option.match(authorId, {
          onNone: () => true,
          onSome: (userId) => HashSet.has(botUserIds, userId),
        });

      return {
        sourceChannelId,
        atMs,
        isBot,
        authorId,
        botName: Option.firstSomeOf([
          Option.fromNullable(source.bot_profile?.name),
          Option.fromNullable(source.username),
        ]).pipe(Option.filter((name) => isBot && name.length > 0)),
      } satisfies ActivitySample;
    }),
  );

interface ProbeEvidenceOptions {
  readonly sourceChannelId: string;
  readonly search: SlackMessageSearch;
  readonly botUserIds: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

export const probeEvidence = ({
  sourceChannelId,
  search,
  botUserIds,
  windowStartMs,
}: ProbeEvidenceOptions) => {
  const samples = Array.filterMap(search.matches, (source) =>
    matchSample({ source, sourceChannelId, botUserIds }),
  );
  const summary = summarizeActivity(samples, windowStartMs);
  const reachedWindowStart = Array.some(samples, ({ atMs }) => atMs < windowStartMs);

  return {
    sourceChannelId,
    recentMessageCount: reachedWindowStart ? summary.sampledMessageCount : search.total,
    coveredSince: new Date(windowStartMs),
    ...summary,
  };
};

interface SweepEvidenceOptions {
  readonly sourceChannelIds: ReadonlyArray<string>;
  readonly matches: ReadonlyArray<SlackSearchMatch>;
  readonly probes: HashMap.HashMap<string, SlackMessageSearch>;
  readonly watermarkMs: Option.Option<number>;
  readonly botUserIds: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

export const sweepEvidence = ({
  sourceChannelIds,
  matches,
  probes,
  watermarkMs,
  botUserIds,
  windowStartMs,
}: SweepEvidenceOptions) => {
  const grouped = Array.groupBy(
    Array.filterMap(matches, (source) =>
      Option.flatMap(source.channelId, (sourceChannelId) =>
        matchSample({ source, sourceChannelId, botUserIds }),
      ),
    ),
    ({ sourceChannelId }) => sourceChannelId,
  );
  const summaries = HashMap.fromIterable(
    Array.map(
      Object.entries(grouped),
      ([sourceChannelId, samples]) =>
        [sourceChannelId, summarizeActivity(samples, windowStartMs)] as const,
    ),
  );

  return Array.filterMap(sourceChannelIds, (sourceChannelId) =>
    Option.match(HashMap.get(probes, sourceChannelId), {
      onSome: (search) =>
        Option.some(probeEvidence({ sourceChannelId, search, botUserIds, windowStartMs })),
      onNone: () =>
        Option.map(watermarkMs, (coveredSinceMs) => {
          const summary = Option.getOrElse(
            HashMap.get(summaries, sourceChannelId),
            () => EMPTY_ACTIVITY_SUMMARY,
          );

          return {
            sourceChannelId,
            recentMessageCount: summary.sampledMessageCount,
            coveredSince: new Date(coveredSinceMs),
            ...summary,
          };
        }),
    }),
  );
};

interface ExportEvidenceOptions {
  readonly sourceChannelId: string;
  readonly messages: ReadonlyArray<ExportMessage>;
  readonly botUserIds: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

export const exportEvidence = ({
  sourceChannelId,
  messages,
  botUserIds,
  windowStartMs,
}: ExportEvidenceOptions) => {
  const summary = summarizeActivity(
    Array.filterMap(messages, (source) => exportSample({ source, sourceChannelId, botUserIds })),
    windowStartMs,
  );

  return {
    sourceChannelId,
    recentMessageCount: summary.sampledMessageCount,
    coveredSince: new Date(windowStartMs),
    ...summary,
  };
};
