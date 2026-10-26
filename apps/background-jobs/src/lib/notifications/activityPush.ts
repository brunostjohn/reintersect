import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { Array, HashMap, Option } from "effect";

export interface ActivityPushPolicy {
  readonly needsYouSubjects: HashMap.HashMap<string, string>;
}

export const NO_ACTIVITY_PUSHES: ActivityPushPolicy = { needsYouSubjects: HashMap.empty() };

const pushDelivery = (policy: ActivityPushPolicy) => (delivery: NotificationDeliveryEncoded) =>
  Option.map(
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

export const pushDeliveries = (
  deliveries: ReadonlyArray<NotificationDeliveryEncoded>,
  policy: ActivityPushPolicy,
) => Array.filterMap(deliveries, pushDelivery(policy));
