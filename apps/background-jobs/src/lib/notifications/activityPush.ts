import type { ActivityLinkFocus, NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { encodeActivityLinkFocus } from "@reintersect/effect/schema";
import { Array, HashMap, Option } from "effect";

export interface ActivityPushTarget {
  readonly subjectKey: string;
  readonly focus: ActivityLinkFocus;
}

export interface ActivityPushPolicy {
  readonly needsYouSubjects: HashMap.HashMap<string, ActivityPushTarget>;
}

export const NO_ACTIVITY_PUSHES: ActivityPushPolicy = { needsYouSubjects: HashMap.empty() };

const pushDelivery = (policy: ActivityPushPolicy) => (delivery: NotificationDeliveryEncoded) =>
  Option.map(
    HashMap.get(policy.needsYouSubjects, delivery.memberId),
    ({ subjectKey, focus }): NotificationDeliveryEncoded => ({
      ...delivery,
      data: {
        ...delivery.data,
        browserTag: subjectKey,
        browserRenotify: true,
        activitySubjectKey: subjectKey,
        activityFocus: encodeActivityLinkFocus(focus),
      },
    }),
  );

export const pushDeliveries = (
  deliveries: ReadonlyArray<NotificationDeliveryEncoded>,
  policy: ActivityPushPolicy,
) => Array.filterMap(deliveries, pushDelivery(policy));
