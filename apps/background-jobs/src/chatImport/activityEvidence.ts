import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe } from "effect";
import { SLACK_ACTIVITY_BOT_NAMES_LIMIT } from "#chatImport/constants";

export interface ChannelActivityEvidence {
  readonly sourceChannelId: string;
  readonly recentMessageCount: number;
  readonly sampledMessageCount: number | null;
  readonly botMessageCount: number | null;
  readonly humanAuthorCount: number | null;
  readonly botNames: ReadonlyArray<string>;
  readonly newestMessageAt: Option.Option<Date>;
  readonly coveredSince: Date;
  readonly postCount?: number;
}

export interface ActivitySample {
  readonly sourceChannelId: string;
  readonly atMs: number;
  readonly isBot: boolean;
  readonly authorId: Option.Option<string>;
  readonly botName: Option.Option<string>;
}

export interface ActivitySummary {
  readonly sampledMessageCount: number;
  readonly botMessageCount: number;
  readonly humanAuthorCount: number;
  readonly botNames: ReadonlyArray<string>;
  readonly newestMessageAt: Option.Option<Date>;
}

export const EMPTY_ACTIVITY_SUMMARY: ActivitySummary = {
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

export const summarizeActivity = (
  samples: ReadonlyArray<ActivitySample>,
  windowStartMs: number,
) => {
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

interface WriteActivityEvidenceOptions {
  readonly importId: string;
  readonly evidence: ReadonlyArray<ChannelActivityEvidence>;
}

export const writeActivityEvidence = Effect.fn("chatImport.writeActivityEvidence")(function* ({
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
    UPDATE "ChatImportChannel" AS c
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
      "postCount" = COALESCE(v.post_count, c."postCount"),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(evidence, ({ sourceChannelId }) => sourceChannelId)}::text[],
      ${Array.map(evidence, ({ recentMessageCount }) => recentMessageCount)}::integer[],
      ${Array.map(evidence, ({ sampledMessageCount }) => sampledMessageCount)}::integer[],
      ${Array.map(evidence, ({ botMessageCount }) => botMessageCount)}::integer[],
      ${Array.map(evidence, ({ humanAuthorCount }) => humanAuthorCount)}::integer[],
      ${Array.map(evidence, ({ botNames }) => JSON.stringify(botNames))}::text[],
      ${Array.map(evidence, ({ newestMessageAt }) =>
        Option.getOrNull(Option.map(newestMessageAt, (date) => date.toISOString())),
      )}::text[],
      ${Array.map(evidence, ({ coveredSince }) => coveredSince.toISOString())}::text[],
      ${Array.map(evidence, ({ postCount }) => postCount ?? null)}::integer[]
    ) AS v(
      source_channel_id, recent_message_count, sampled_message_count, bot_message_count,
      human_author_count, bot_names, newest_message_at, activity_covered_since, post_count
    )
    WHERE c."importId" = ${importId} AND c."sourceChannelId" = v.source_channel_id
  `);
});
