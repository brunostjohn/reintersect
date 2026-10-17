import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import type { RateLimitReason, SpokenEntry } from "./types.ts";
import { Array, Duration, HashSet, Option, Order } from "effect";
import {
  PROACTIVE_CASE_COOLDOWN,
  PROACTIVE_DAILY_CAP,
  PROACTIVE_DAY,
  PROACTIVE_SPACING,
} from "./config.ts";

export const reopensKey = (decisionId: string) => `reopens:decision:${decisionId}`;

export const sameTopicKey = (postId: string, otherPostId: string) => {
  const [first, second] = Array.sort([postId, otherPostId], Order.string);

  return `same_topic:pair:${first}:${second}`;
};

export interface CircleLimitOptions {
  readonly ledger: ReadonlyArray<SpokenEntry>;
  readonly proactiveCase: ProactiveCase;
  readonly postId: string;
  readonly nowMs: number;
}

const within = (nowMs: number, window: Duration.Duration) => (atMs: number) =>
  atMs > nowMs - Duration.toMillis(window);

export const circleLimitReason = ({ ledger, proactiveCase, postId, nowMs }: CircleLimitOptions) => {
  const recentCase = Array.some(
    ledger,
    (entry) =>
      entry.proactiveCase === proactiveCase &&
      entry.postId === postId &&
      within(nowMs, PROACTIVE_CASE_COOLDOWN)(entry.atMs),
  );
  const today = Array.filter(ledger, ({ atMs }) => within(nowMs, PROACTIVE_DAY)(atMs));
  const lastHour = Array.some(ledger, ({ atMs }) => within(nowMs, PROACTIVE_SPACING)(atMs));

  if (recentCase) return Option.some<RateLimitReason>("case_cooldown");
  if (today.length >= PROACTIVE_DAILY_CAP) return Option.some<RateLimitReason>("daily_cap");
  if (lastHour) return Option.some<RateLimitReason>("too_soon");

  return Option.none<RateLimitReason>();
};

export interface RateLimitOptions extends CircleLimitOptions {
  readonly keys: ReadonlyArray<string>;
  readonly spokenKeys: HashSet.HashSet<string>;
}

export const rateLimitReason = ({ keys, spokenKeys, ...circle }: RateLimitOptions) =>
  Array.some(keys, (key) => HashSet.has(spokenKeys, key))
    ? Option.some<RateLimitReason>("already_spoken")
    : circleLimitReason(circle);
