import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import {
  memberPresence,
  memberPresenceSelect,
  presenceOverrideWhere,
} from "@reintersect/database/turnState";
import { CALL_RINGING_NOTIFICATION_TYPE, dndSilencesAlert } from "@reintersect/effect/schema";
import { Array, Clock, Effect, HashMap, Option } from "effect";

export const withoutDndSilencedPushes = Effect.fn("notifications.withoutDndSilencedPushes")(
  function* (deliveries: ReadonlyArray<NotificationDeliveryEncoded>) {
    const db = yield* PrismaService;

    if (deliveries.length === 0) return deliveries;

    const now = yield* Clock.currentTimeMillis;
    const members = yield* db.member
      .findMany({
        where: {
          id: { in: Array.dedupe(Array.map(deliveries, ({ memberId }) => memberId)) },
          ...presenceOverrideWhere("dnd"),
        },
        select: { id: true, dndCallsRing: true, ...memberPresenceSelect },
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", (cause) =>
          Effect.logWarning("Failed to check do not disturb; sending pushes", { cause }).pipe(
            Effect.as([]),
          ),
        ),
      );
    const dndByMemberId = HashMap.fromIterable(Array.map(members, (member) => [member.id, member]));
    const kept = Array.filter(deliveries, (delivery) =>
      Option.match(HashMap.get(dndByMemberId, delivery.memberId), {
        onNone: () => true,
        onSome: (member) => {
          const presence = memberPresence(member);

          return !dndSilencesAlert({
            override: presence.presenceOverride,
            until: presence.presenceOverrideUntil,
            now,
            dndCallsRing: member.dndCallsRing,
            callRing: delivery.notificationType === CALL_RINGING_NOTIFICATION_TYPE,
          });
        },
      }),
    );

    yield* Effect.annotateCurrentSpan({ dndSilencedPushCount: deliveries.length - kept.length });
    return kept;
  },
);
