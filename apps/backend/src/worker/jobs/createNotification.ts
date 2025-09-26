import { NotificationType } from "@reintersect/database";
import { db, redis } from "@/db";
import { createJob } from "./job";
import { z } from "zod";
import { stringify } from "superjson";

export const createNotificationJob = createJob({
  id: "create-notification",
  payload: z.object({
    memberIds: z.array(z.string()),
    primaryAction: z
      .object({
        label: z.string(),
        url: z.string(),
      })
      .optional(),
    secondaryAction: z
      .object({
        label: z.string(),
        url: z.string(),
      })
      .optional(),
    tags: z.array(z.string()),
    subject: z.string().optional(),
    body: z.string(),
    redirectUrl: z.string().optional(),
    data: z.record(z.string(), z.any()),
    notificationType: z.nativeEnum(NotificationType),
    avatar: z.string().optional(),
  }),
  run: async ({
    memberIds,
    primaryAction,
    secondaryAction,
    tags,
    subject,
    body,
    redirectUrl,
    data,
    notificationType,
    avatar,
  }) => {
    const { result: notifications } = await db.notification.createManyAndReturn({
      data: memberIds.map((memberId) => ({
        memberId,
        body,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: data as any,
        notificationType,
        avatar,
        primaryActionLabel: primaryAction?.label,
        primaryActionUrl: primaryAction?.url,
        secondaryActionLabel: secondaryAction?.label,
        secondaryActionUrl: secondaryAction?.url,
        tags,
        subject,
        redirectUrl,
      })),
    });

    const pipeline = redis.pipeline();
    for (const notification of notifications) {
      pipeline.publish(
        `reintersect::notifications::${notification.memberId}`,
        stringify({
          type: "notification",
          notification,
        })
      );
    }
    await pipeline.exec();
  },
});
