import type { SlackMessageSearch, SlackSearchMatch } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { classifyMessage, isBotMessage } from "@reintersect/slack-export";
import {
  Array,
  DateTime,
  Duration,
  Effect,
  HashMap,
  HashSet,
  Option,
  Order,
  pipe,
  Schema,
} from "effect";
import { SLACK_ACTIVITY_BOT_NAMES_LIMIT } from "#slackImport/constants";

export interface ChannelActivityEvidence {
  readonly slackChannelId: string;
  readonly recentMessageCount: number;
  readonly sampledMessageCount: number;
  readonly botMessageCount: number;
  readonly humanAuthorCount: number;
  readonly botNames: ReadonlyArray<string>;
  readonly newestMessageAt: Option.Option<Date>;
  readonly coveredSince: Date;
}

export interface ActivityWindow {
  readonly nowMs: number;
  readonly startMs: number;
  readonly after: string;
}

interface ActivitySample {
  readonly slackChannelId: string;
  readonly atMs: number;
  readonly isBot: boolean;
  readonly authorId: Option.Option<string>;
  readonly botName: Option.Option<string>;
}

type ActivitySummary = Omit<
  ChannelActivityEvidence,
  "slackChannelId" | "recentMessageCount" | "coveredSince"
>;

type ExportMessage = Parameters<typeof isBotMessage>[0];

export const DAY_MS = Duration.toMillis(Duration.days(1));

const AFTER_DATE_TIMEZONE_SLACK_MS = 2 * DAY_MS;

const EMPTY_SUMMARY: ActivitySummary = {
  sampledMessageCount: 0,
  botMessageCount: 0,
  humanAuthorCount: 0,
  botNames: [],
  newestMessageAt: Option.none(),
};

const BY_FREQUENCY = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ([, count]: readonly [string, number]) => count)),
  Order.mapInput(Order.string, ([name]: readonly [string, number]) => name),
);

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
  readonly slackChannelId: string;
  readonly botUserIds: HashSet.HashSet<string>;
}

const matchSample = ({ source, slackChannelId, botUserIds }: SampleOptions<SlackSearchMatch>) =>
  Option.map(slackTsMs(source.ts), (atMs) => {
    const isBot = isBotMatch(source, botUserIds);

    return {
      slackChannelId,
      atMs,
      isBot,
      authorId: source.userId,
      botName: Option.filter(source.username, () => isBot),
    } satisfies ActivitySample;
  });

const exportSample = ({ source, slackChannelId, botUserIds }: SampleOptions<ExportMessage>) =>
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
        slackChannelId,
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

const frequentNames = (names: ReadonlyArray<string>) =>
  pipe(
    Array.reduce(names, HashMap.empty<string, number>(), (counts, name) =>
      HashMap.modifyAt(counts, name, (count) => Option.some(Option.getOrElse(count, () => 0) + 1)),
    ),
    HashMap.toEntries,
    Array.sort(BY_FREQUENCY),
    Array.take(SLACK_ACTIVITY_BOT_NAMES_LIMIT),
    Array.map(([name]) => name),
  );

const summarize = (samples: ReadonlyArray<ActivitySample>, windowStartMs: number) => {
  const [human, bot] = pipe(
    Array.filter(samples, ({ atMs }) => atMs >= windowStartMs),
    Array.partition(({ isBot }) => isBot),
  );

  return {
    sampledMessageCount: human.length + bot.length,
    botMessageCount: bot.length,
    humanAuthorCount: HashSet.size(
      HashSet.fromIterable(Array.filterMap(human, ({ authorId }) => authorId)),
    ),
    botNames: frequentNames(Array.filterMap(bot, ({ botName }) => botName)),
    newestMessageAt: Array.match(samples, {
      onEmpty: () => Option.none(),
      onNonEmpty: (present) =>
        Option.some(
          new Date(
            Array.max(
              Array.map(present, ({ atMs }) => atMs),
              Order.number,
            ),
          ),
        ),
    }),
  } satisfies ActivitySummary;
};

interface ProbeEvidenceOptions {
  readonly slackChannelId: string;
  readonly search: SlackMessageSearch;
  readonly botUserIds: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

export const probeEvidence = ({
  slackChannelId,
  search,
  botUserIds,
  windowStartMs,
}: ProbeEvidenceOptions) => {
  const samples = Array.filterMap(search.matches, (source) =>
    matchSample({ source, slackChannelId, botUserIds }),
  );
  const summary = summarize(samples, windowStartMs);
  const reachedWindowStart = Array.some(samples, ({ atMs }) => atMs < windowStartMs);

  return {
    slackChannelId,
    recentMessageCount: reachedWindowStart ? summary.sampledMessageCount : search.total,
    coveredSince: new Date(windowStartMs),
    ...summary,
  };
};

interface SweepEvidenceOptions {
  readonly slackChannelIds: ReadonlyArray<string>;
  readonly matches: ReadonlyArray<SlackSearchMatch>;
  readonly probes: HashMap.HashMap<string, SlackMessageSearch>;
  readonly watermarkMs: Option.Option<number>;
  readonly botUserIds: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

export const sweepEvidence = ({
  slackChannelIds,
  matches,
  probes,
  watermarkMs,
  botUserIds,
  windowStartMs,
}: SweepEvidenceOptions) => {
  const grouped = Array.groupBy(
    Array.filterMap(matches, (source) =>
      Option.flatMap(source.channelId, (slackChannelId) =>
        matchSample({ source, slackChannelId, botUserIds }),
      ),
    ),
    ({ slackChannelId }) => slackChannelId,
  );
  const summaries = HashMap.fromIterable(
    Array.map(
      Object.entries(grouped),
      ([slackChannelId, samples]) => [slackChannelId, summarize(samples, windowStartMs)] as const,
    ),
  );

  return Array.filterMap(slackChannelIds, (slackChannelId) =>
    Option.match(HashMap.get(probes, slackChannelId), {
      onSome: (search) =>
        Option.some(probeEvidence({ slackChannelId, search, botUserIds, windowStartMs })),
      onNone: () =>
        Option.map(watermarkMs, (coveredSinceMs) => {
          const summary = Option.getOrElse(
            HashMap.get(summaries, slackChannelId),
            () => EMPTY_SUMMARY,
          );

          return {
            slackChannelId,
            recentMessageCount: summary.sampledMessageCount,
            coveredSince: new Date(coveredSinceMs),
            ...summary,
          };
        }),
    }),
  );
};

interface ExportEvidenceOptions {
  readonly slackChannelId: string;
  readonly messages: ReadonlyArray<ExportMessage>;
  readonly botUserIds: HashSet.HashSet<string>;
  readonly windowStartMs: number;
}

export const exportEvidence = ({
  slackChannelId,
  messages,
  botUserIds,
  windowStartMs,
}: ExportEvidenceOptions) => {
  const summary = summarize(
    Array.filterMap(messages, (source) => exportSample({ source, slackChannelId, botUserIds })),
    windowStartMs,
  );

  return {
    slackChannelId,
    recentMessageCount: summary.sampledMessageCount,
    coveredSince: new Date(windowStartMs),
    ...summary,
  };
};

interface WriteActivityEvidenceOptions {
  readonly importId: string;
  readonly evidence: ReadonlyArray<ChannelActivityEvidence>;
}

export const writeActivityEvidence = Effect.fn("slackImport.writeActivityEvidence")(function* ({
  importId,
  evidence,
}: WriteActivityEvidenceOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.evidence_channels": evidence.length,
  });

  if (Array.isEmptyReadonlyArray(evidence)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "SlackImportChannel" AS c
    SET "recentMessageCount" = v.recent_message_count,
      "sampledMessageCount" = v.sampled_message_count,
      "botMessageCount" = v.bot_message_count,
      "humanAuthorCount" = v.human_author_count,
      "botNames" = ARRAY(
        SELECT bot.name
        FROM jsonb_array_elements_text(v.bot_names::jsonb) WITH ORDINALITY AS bot(name, position)
        ORDER BY bot.position
      ),
      "newestMessageAt" = GREATEST(c."newestMessageAt", v.newest_message_at::timestamp(3)),
      "activityCoveredSince" = v.activity_covered_since::timestamp(3),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(evidence, ({ slackChannelId }) => slackChannelId)}::text[],
      ${Array.map(evidence, ({ recentMessageCount }) => recentMessageCount)}::integer[],
      ${Array.map(evidence, ({ sampledMessageCount }) => sampledMessageCount)}::integer[],
      ${Array.map(evidence, ({ botMessageCount }) => botMessageCount)}::integer[],
      ${Array.map(evidence, ({ humanAuthorCount }) => humanAuthorCount)}::integer[],
      ${Array.map(evidence, ({ botNames }) => JSON.stringify(botNames))}::text[],
      ${Array.map(evidence, ({ newestMessageAt }) =>
        Option.getOrNull(Option.map(newestMessageAt, (date) => date.toISOString())),
      )}::text[],
      ${Array.map(evidence, ({ coveredSince }) => coveredSince.toISOString())}::text[]
    ) AS v(
      slack_channel_id, recent_message_count, sampled_message_count, bot_message_count,
      human_author_count, bot_names, newest_message_at, activity_covered_since
    )
    WHERE c."importId" = ${importId} AND c."slackChannelId" = v.slack_channel_id
  `);
});
