import type { GroupingChannel } from "./types.ts";
import { Array, HashSet, Option, pipe } from "effect";
import {
  BOT_FEED_MAX_HUMAN_AUTHORS,
  BOT_FEED_MIN_BOT_SHARE,
  BOT_FEED_MIN_SAMPLED_MESSAGES,
} from "./constants.ts";
import { tokenizeChannelName } from "./tokens.ts";

const BOT_FEED_PREFIXES = HashSet.make(
  "alert",
  "alerts",
  "notif",
  "notifications",
  "feed",
  "feeds",
  "bot",
  "bots",
  "sys",
  "logs",
);

const BOT_FEED_SUFFIX =
  /-(alerts?|notifications|notifs|feed|logs|bots?|ci|deploys|builds|monitoring)$/i;

const PROBE_HINT_WORDS = HashSet.make(
  "updates",
  "events",
  "signups",
  "submissions",
  "status",
  "errors",
  "incidents",
);

const FEED_WORDS = HashSet.make(
  "alert",
  "alerts",
  "notif",
  "notifs",
  "notification",
  "notifications",
  "feed",
  "feeds",
  "bot",
  "bots",
  "logs",
  "ci",
  "cd",
  "deploys",
  "deployments",
  "builds",
  "monitoring",
  "uptime",
  "webhook",
  "webhooks",
);

const INTEGRATION_NAMES = HashSet.make(
  "linear",
  "stripe",
  "launchdarkly",
  "posthog",
  "cloudflare",
  "typeform",
  "github",
  "gitlab",
  "bitbucket",
  "jira",
  "asana",
  "trello",
  "sentry",
  "bugsnag",
  "rollbar",
  "pagerduty",
  "opsgenie",
  "datadog",
  "newrelic",
  "grafana",
  "splunk",
  "circleci",
  "jenkins",
  "buildkite",
  "vercel",
  "netlify",
  "heroku",
  "dependabot",
  "renovate",
  "snyk",
  "statuspage",
  "pingdom",
  "salesforce",
  "sfdc",
  "hubspot",
  "zendesk",
  "intercom",
  "gong",
  "zapier",
);

const FEED_DESCRIPTION = /\b(automated|notifications from|alerts from|posts from)\b/i;

const DESCRIPTION_WORD_BOUNDARY = /[^\p{L}\p{N}]+/u;

const UNPROVEN_FEED_MAX_HUMAN_MEMBERS = 1;

export type BotFeedSource = "evidence" | "name" | "membership" | "description";

export type BotFeedEvidence = Pick<
  GroupingChannel,
  "sampledMessageCount" | "botMessageCount" | "humanAuthorCount"
>;

export interface BotFeedOptions
  extends Pick<
    GroupingChannel,
    "name" | "topic" | "purpose" | "sampledMessageCount" | "botMessageCount" | "humanAuthorCount"
  > {
  readonly botMemberCount: number;
  readonly humanMemberCount: number;
  readonly membersKnown: boolean;
}

export const isStrongBotFeed = (name: string) =>
  BOT_FEED_SUFFIX.test(name) ||
  Option.exists(tokenizeChannelName(name).prefix, (prefix) =>
    HashSet.has(BOT_FEED_PREFIXES, prefix),
  );

const withJoinedPairs = (words: ReadonlyArray<string>) => [
  ...words,
  ...Array.zipWith(words, Array.drop(words, 1), (left, right) => left + right),
];

const nameWords = (name: string) => {
  const { prefix, tokens } = tokenizeChannelName(name);

  return withJoinedPairs([...Option.toArray(prefix), ...tokens]);
};

const descriptionWords = (description: string) =>
  withJoinedPairs(
    Array.filter(description.toLowerCase().split(DESCRIPTION_WORD_BOUNDARY), (word) => word !== ""),
  );

const mentionsIntegration = (words: ReadonlyArray<string>) =>
  Array.some(words, (word) => HashSet.has(INTEGRATION_NAMES, word));

const namedLikeFeed = (name: string) =>
  Array.some(
    nameWords(name),
    (word) => HashSet.has(FEED_WORDS, word) || HashSet.has(INTEGRATION_NAMES, word),
  );

const describedAsFeed = ({ topic, purpose }: Pick<GroupingChannel, "topic" | "purpose">) => {
  const description = `${topic} ${purpose}`;

  return FEED_DESCRIPTION.test(description) || mentionsIntegration(descriptionWords(description));
};

export const looksLikeFeed = (channel: Pick<GroupingChannel, "name" | "topic" | "purpose">) =>
  isStrongBotFeed(channel.name) ||
  namedLikeFeed(channel.name) ||
  Array.some(nameWords(channel.name), (word) => HashSet.has(PROBE_HINT_WORDS, word)) ||
  describedAsFeed(channel);

const authorshipVerdict = (evidence: BotFeedEvidence) =>
  pipe(
    Option.all({
      sampled: Option.fromNullable(evidence.sampledMessageCount),
      bots: Option.fromNullable(evidence.botMessageCount),
      humanAuthors: Option.fromNullable(evidence.humanAuthorCount),
    }),
    Option.filter(({ sampled }) => sampled >= BOT_FEED_MIN_SAMPLED_MESSAGES),
    Option.map(
      ({ sampled, bots, humanAuthors }) =>
        bots / sampled >= BOT_FEED_MIN_BOT_SHARE && humanAuthors <= BOT_FEED_MAX_HUMAN_AUTHORS,
    ),
  );

export const provenBotFeed = (evidence: BotFeedEvidence) =>
  Option.getOrElse(authorshipVerdict(evidence), () => false);

const sourceWithoutEvidence = (options: BotFeedOptions) => {
  if (!options.membersKnown) return Option.none<BotFeedSource>();
  if (options.botMemberCount > options.humanMemberCount) {
    return Option.some<BotFeedSource>("membership");
  }
  if (options.humanMemberCount > UNPROVEN_FEED_MAX_HUMAN_MEMBERS) {
    return Option.none<BotFeedSource>();
  }
  if (options.botMemberCount > 0 && namedLikeFeed(options.name)) {
    return Option.some<BotFeedSource>("membership");
  }
  if (isStrongBotFeed(options.name) || mentionsIntegration(nameWords(options.name))) {
    return Option.some<BotFeedSource>("name");
  }
  if (describedAsFeed(options)) return Option.some<BotFeedSource>("description");

  return Option.none<BotFeedSource>();
};

const humanMessageSampled = (evidence: BotFeedEvidence) =>
  pipe(
    Option.all({
      sampled: Option.fromNullable(evidence.sampledMessageCount),
      bots: Option.fromNullable(evidence.botMessageCount),
    }),
    Option.exists(({ sampled, bots }) => sampled > bots),
  );

export const botFeedSource = (options: BotFeedOptions) =>
  Option.match(authorshipVerdict(options), {
    onNone: () =>
      humanMessageSampled(options) ? Option.none<BotFeedSource>() : sourceWithoutEvidence(options),
    onSome: (isFeed) =>
      isFeed ? Option.some<BotFeedSource>("evidence") : Option.none<BotFeedSource>(),
  });

export const isBotFeed = (options: BotFeedOptions) => Option.isSome(botFeedSource(options));
