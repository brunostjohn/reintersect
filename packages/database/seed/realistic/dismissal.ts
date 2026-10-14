import type { ConversationPlan, InstancePlan } from "./instancePlan";
import type { SeedProfile } from "./profile";
import type { CardOp, DismissOp } from "./types";
import { AGREEMENT_HOLD } from "@reintersect/chat-structuring/status";
import { Array, Duration, HashMap, Option, Order, pipe } from "effect";
import { HOUR_MS, MINUTE_MS } from "./calibration";
import { personByKey } from "./people";

const DISMISSER_KEY = "bruno";
const DISMISS_AFTER_HOLD_MS = 30 * MINUTE_MS;

interface Candidate {
  readonly plan: InstancePlan;
  readonly conversation: ConversationPlan;
  readonly agreedAt: number;
}

const byPreference = Order.combine(
  Order.mapInput(Order.boolean, ({ plan }: Candidate) => plan.context.instance.curated),
  Order.reverse(Order.mapInput(Order.number, ({ agreedAt }: Candidate) => agreedAt)),
);

interface ExtraDismissalOptions {
  readonly plans: ReadonlyArray<InstancePlan>;
  readonly decisionOps: HashMap.HashMap<string, ReadonlyArray<CardOp>>;
  readonly profile: SeedProfile;
  readonly nowMs: number;
}

export const extraDismissalOps = ({
  plans,
  decisionOps,
  profile,
  nowMs,
}: ExtraDismissalOptions) => {
  const hold = Duration.toMillis(AGREEMENT_HOLD);
  const drifted = Array.filterMap(profile.circles, (circle) =>
    circle.away.includes(DISMISSER_KEY) || circle.peeking.includes(DISMISSER_KEY)
      ? Option.some(circle.key)
      : Option.none(),
  );
  const decided = (plan: InstancePlan, key: string) =>
    Option.exists(HashMap.get(decisionOps, plan.context.instance.key), (ops) =>
      Array.some(ops, (op) => op.key === key),
    );

  return pipe(
    Array.flatMap(plans, (plan) =>
      Array.filterMap(plan.conversations, (conversation) =>
        Option.map(Option.fromNullable(conversation.card.agreedAt), (agreedAt) => ({
          plan,
          conversation,
          agreedAt,
        })),
      ),
    ),
    Array.filter(
      ({ plan, conversation, agreedAt }) =>
        conversation.card.phase === "agreed" &&
        agreedAt <= nowMs - hold - HOUR_MS &&
        Option.isNone(conversation.mergedIntoKey) &&
        !decided(plan, conversation.key) &&
        !drifted.includes(plan.context.instance.circleKey),
    ),
    Array.sort(byPreference),
    Array.head,
    Option.flatMap(({ plan, conversation, agreedAt }) =>
      Option.map(personByKey(profile.people, DISMISSER_KEY), ({ memberId }) => {
        const op: DismissOp = {
          kind: "dismiss",
          key: conversation.key,
          atMs: Math.min(nowMs - MINUTE_MS, agreedAt + hold + DISMISS_AFTER_HOLD_MS),
          memberId,
        };

        return [plan.context.instance.key, [op]] as const;
      }),
    ),
    Option.toArray,
    (entries) => HashMap.fromIterable<string, ReadonlyArray<CardOp>>(entries),
  );
};
