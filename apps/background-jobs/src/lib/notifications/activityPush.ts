import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import type { ActivityPlan } from "./activityWriter";
import { Array, HashMap, HashSet, Option, pipe } from "effect";

export interface ActivityPushPolicy {
  readonly activityMemberIds: HashSet.HashSet<string>;
  readonly needsYouSubjects: HashMap.HashMap<string, string>;
}

export const LEGACY_PUSH_POLICY: ActivityPushPolicy = {
  activityMemberIds: HashSet.empty(),
  needsYouSubjects: HashMap.empty(),
};

interface ActivityPushPolicyOptions {
  readonly activityMemberIds: HashSet.HashSet<string>;
  readonly plan: Option.Option<ActivityPlan>;
}

export const activityPushPolicy = ({
  activityMemberIds,
  plan,
}: ActivityPushPolicyOptions): ActivityPushPolicy => ({
  activityMemberIds,
  needsYouSubjects: pipe(
    Option.toArray(plan),
    Array.flatMap(({ events }) => events),
    Array.filterMap((event) =>
      event.classification.tier === "needsYou"
        ? Option.some([event.memberId, event.subjectKey] as const)
        : Option.none(),
    ),
    HashMap.fromIterable,
  ),
});

const pushDelivery = (policy: ActivityPushPolicy) => (delivery: NotificationDeliveryEncoded) => {
  if (!HashSet.has(policy.activityMemberIds, delivery.memberId)) return Option.some(delivery);

  return Option.map(
    HashMap.get(policy.needsYouSubjects, delivery.memberId),
    (subjectKey): NotificationDeliveryEncoded => ({
      ...delivery,
      data: {
        ...delivery.data,
        browserTag: subjectKey,
        browserRenotify: true,
        activitySubjectKey: subjectKey,
      },
    }),
  );
};

export const pushDeliveries = (
  deliveries: ReadonlyArray<NotificationDeliveryEncoded>,
  policy: ActivityPushPolicy,
) => Array.filterMap(deliveries, pushDelivery(policy));
