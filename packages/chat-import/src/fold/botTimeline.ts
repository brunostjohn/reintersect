import type { FoldBotMessage } from "./types.ts";
import { Array, Order } from "effect";
import { FOLD_BOT_REPLY_CAP } from "./content.ts";

const TIMELINE_TOOLS = [
  "pagerduty",
  "opsgenie",
  "datadog",
  "sentry",
  "grafana",
  "newrelic",
  "honeycomb",
  "incidentio",
  "rootly",
  "firehydrant",
  "statuspage",
  "betterstack",
  "checkly",
  "cronitor",
  "uptimerobot",
  "splunk",
  "elastic",
  "alertmanager",
  "cloudwatch",
  "azuremonitor",
  "github",
  "gitlab",
  "vercel",
  "railway",
  "heroku",
  "circleci",
  "buildkite",
  "jenkins",
  "argo",
  "launchdarkly",
  "jira",
  "linear",
];

const CHATTY_BOTS = [
  "giphy",
  "polly",
  "standuply",
  "geekbot",
  "donut",
  "birthday",
  "karma",
  "workflow",
  "reminder",
];

const STATE_CHANGE_TEXT =
  /\b(triggered|resolved|acknowledged|escalated|firing|recovered|deployed|rolled back|degraded)\b/i;

const ALERT_TEXT = /\b(incident|outage|sev[\s-]?\d|sev|status ?page)\b/i;

const BY_CREATED_AT = Order.combine(
  Order.mapInput(Order.number, (message: FoldBotMessage) => message.createdAtMs),
  Order.mapInput(Order.string, (message: FoldBotMessage) => message.sourceMessageId),
);

const nameWords = (message: FoldBotMessage) =>
  Array.filter(message.botName.toLowerCase().split(/[^a-z0-9]+/), (word) => word.length > 0);

const nameStartsWithAny = (message: FoldBotMessage, keys: ReadonlyArray<string>) => {
  const words = nameWords(message);
  const suffixes = Array.map(words, (_, index) => words.slice(index).join(""));

  return Array.some(suffixes, (suffix) => Array.some(keys, (key) => suffix.startsWith(key)));
};

export const isStateChangeMessage = (message: FoldBotMessage) =>
  STATE_CHANGE_TEXT.test(message.text);

export const botTimelineSignal = (message: FoldBotMessage) => {
  if (nameStartsWithAny(message, CHATTY_BOTS)) return "noise";
  if (nameStartsWithAny(message, TIMELINE_TOOLS)) return "timeline";
  if (isStateChangeMessage(message) || ALERT_TEXT.test(message.text)) return "timeline";

  return "noise";
};

export const selectBotTimeline = (
  messages: ReadonlyArray<FoldBotMessage>,
  cap = FOLD_BOT_REPLY_CAP,
) => {
  const timeline = Array.sort(
    Array.filter(messages, (message) => botTimelineSignal(message) === "timeline"),
    BY_CREATED_AT,
  );

  if (timeline.length <= cap) return timeline;

  const [others, stateChanges] = Array.partition(timeline, isStateChangeMessage);

  return Array.sort(Array.take(Array.appendAll(stateChanges, others), cap), BY_CREATED_AT);
};
