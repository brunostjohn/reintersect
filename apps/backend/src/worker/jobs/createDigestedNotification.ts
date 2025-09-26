import { createJob } from "./job";
import { NotificationType } from "@reintersect/database";
import { z } from "zod";

export const createDigestedNotificationJob = createJob({
  id: "create-digested-notification",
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
    digest: z.object({
      amount: z.number(),
      unit: z.enum(["minutes", "hours", "days"]),
      digestKey: z.string(),
    }),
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
    digest,
  }) => {},
});
