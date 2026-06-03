import { PrismaService } from "@reintersect/database";
import { NotificationKeySchema } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const notificationsServerMutators = {
  markReadByReadKey: defineServerEffectMutator(
    Schema.Struct({
      readKey: NotificationKeySchema,
    }),
    Effect.fn("notifications.markReadByReadKey.server")(function* ({ args: { readKey }, ctx }) {
      const db = yield* PrismaService;

      yield* db.notification.updateMany({
        where: {
          memberId: ctx.memberId,
          isRead: false,
          isArchived: false,
          isSnoozed: false,
          readKeys: { has: readKey },
        },
        data: {
          isRead: true,
          readAt: new Date(),
        },
      });
    }),
  ),
};
