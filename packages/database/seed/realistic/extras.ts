import type { CallPlan } from "./calls";
import type { ConversationPlan, InstancePlan } from "./instancePlan";
import type { SeedProfile } from "./profile";
import type { DecisionOp } from "./types";
import { createPrng } from "@reintersect/chat-structuring/script";
import { Array, HashMap, Option, Order, pipe, Record } from "effect";
import {
  CALL_DURATION_MINUTES,
  DAY_MS,
  DECISIONS_PER_CIRCLE_PER_30_DAYS,
  HOUR_MS,
  HOURS_TO_DECISION,
  MINUTE_MS,
  quantileAt,
} from "./calibration";
import { topMembers } from "./decisions";
import { hashKey } from "./ids";

const MIN_CONVERSATIONS_FOR_DECISIONS = 6;
const DECISION_MIN_AGE_MS = 12 * HOUR_MS;
const RECENT_MS = 4 * DAY_MS;
const BUSY_CIRCLES_WITH_CALLS = 3;
const CALL_TOPIC_LIMIT = 3;

const agreedAt = (conversation: ConversationPlan) =>
  Array.findFirst(conversation.card.history, ({ toPhase }) => toPhase === "agreed").pipe(
    Option.map(({ createdAt }) => createdAt),
  );

const topicSummary = ({ card }: ConversationPlan) =>
  pipe(
    Option.fromNullable(card.whereStands),
    Option.orElse(() => Option.some(card.titleText)),
    Option.filter((summary) => summary !== ""),
    Option.getOrElse(() => "Talked it through"),
  );

const byMessages = Order.reverse(
  Order.mapInput(
    Order.number,
    ({ conversation }: { readonly conversation: ConversationPlan }) => conversation.messages.length,
  ),
);

interface ExtraDecisionOptions {
  readonly plans: ReadonlyArray<InstancePlan>;
  readonly profile: SeedProfile;
  readonly nowMs: number;
}

export const extraDecisionOps = ({ plans, profile, nowMs }: ExtraDecisionOptions) => {
  const target = Math.max(1, Math.round((DECISIONS_PER_CIRCLE_PER_30_DAYS * profile.days) / 30));

  return pipe(
    Array.groupBy(plans, (plan) => plan.context.instance.circleKey),
    Record.values,
    Array.flatMap((circlePlans) => {
      const candidates = pipe(
        Array.flatMap(
          Array.filter(circlePlans, (plan) => !plan.context.instance.curated),
          (plan) => Array.map(plan.conversations, (conversation) => ({ plan, conversation })),
        ),
        Array.filter(
          ({ conversation }) =>
            !Array.isNonEmptyReadonlyArray(conversation.card.decisions) &&
            Option.isNone(conversation.mergedIntoKey),
        ),
        Array.filterMap((candidate) =>
          Option.map(agreedAt(candidate.conversation), (at) => ({ ...candidate, at })),
        ),
        Array.filter(({ at }) => at <= nowMs - DECISION_MIN_AGE_MS),
        Array.sort(
          Order.combine(
            Order.reverse(
              Order.mapInput(
                Order.boolean,
                ({ conversation }: { readonly conversation: ConversationPlan }) =>
                  conversation.card.lastMessageAt >= nowMs - RECENT_MS,
              ),
            ),
            byMessages,
          ),
        ),
      );
      const conversationCount = Array.reduce(
        circlePlans,
        0,
        (sum, plan) => sum + plan.conversations.length,
      );

      return conversationCount < MIN_CONVERSATIONS_FOR_DECISIONS
        ? []
        : Array.take(candidates, target);
    }),
    Array.map(({ plan, conversation, at }) => {
      const prng = createPrng(hashKey(`decide:${conversation.key}`));
      const atMs = Math.round(
        Math.min(at + quantileAt(HOURS_TO_DECISION, prng.float()) * HOUR_MS, nowMs - HOUR_MS),
      );
      const op: DecisionOp = {
        kind: "decision",
        key: conversation.key,
        atMs,
        decisionId: plan.context.id(`decision:extra:${conversation.key}`),
        title: "",
        actorMemberId: Option.getOrNull(Array.head(topMembers(conversation))),
      };

      return [plan.context.instance.key, op] as const;
    }),
    Array.groupBy(([instanceKey]) => instanceKey),
    Record.map((entries) => Array.map(entries, ([, op]) => op)),
    (record) => HashMap.fromIterable(Record.toEntries(record)),
  );
};

export const extraCalls = (plans: ReadonlyArray<InstancePlan>, nowMs: number) =>
  pipe(
    Array.groupBy(plans, (plan) => plan.context.instance.circleKey),
    Record.values,
    Array.sort(
      Order.reverse(
        Order.mapInput(Order.number, (circlePlans: ReadonlyArray<InstancePlan>) =>
          Array.reduce(circlePlans, 0, (sum, plan) => sum + plan.messages.length),
        ),
      ),
    ),
    Array.take(BUSY_CIRCLES_WITH_CALLS),
    Array.filterMap((circlePlans) => {
      const ranked = pipe(
        Array.flatMap(circlePlans, (plan) =>
          Array.map(plan.conversations, (conversation) => ({ plan, conversation })),
        ),
        Array.filter(({ conversation }) => Option.isNone(conversation.mergedIntoKey)),
        Array.sort(byMessages),
      );

      return Option.flatMap(Array.head(ranked), ({ plan, conversation }) => {
        const prng = createPrng(hashKey(`call:${conversation.key}`));
        const startedAt = Option.getOrElse(
          Option.map(
            Array.get(conversation.messages, Math.floor(conversation.messages.length / 2)),
            ({ createdAt }) => createdAt,
          ),
          () => conversation.createdAt,
        );
        const endedAt = Math.round(
          startedAt + quantileAt(CALL_DURATION_MINUTES, prng.float()) * MINUTE_MS,
        );
        const topics: Array.NonEmptyReadonlyArray<ConversationPlan> = [
          conversation,
          ...Array.take(
            Array.filter(
              plan.conversations,
              (other) => other.key !== conversation.key && Option.isNone(other.mergedIntoKey),
            ),
            CALL_TOPIC_LIMIT - 1,
          ),
        ];

        return Option.liftPredicate(
          {
            plan,
            call: {
              id: plan.context.id(`call:extra:${conversation.key}`),
              startedAt,
              endedAt,
              topics: Array.map(topics, (topic) => ({
                key: topic.key,
                summary: topicSummary(topic),
                agreed: false,
              })),
            } satisfies CallPlan,
          },
          () => endedAt < nowMs,
        );
      });
    }),
  );
