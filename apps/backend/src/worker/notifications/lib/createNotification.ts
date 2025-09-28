import { notifications } from "@/worker/notificationsList";
import { backgroundJobs } from "@/worker/queue";
import { createId } from "@paralleldrive/cuid2";
import { getTraceData, startSpan } from "@sentry/node";
import { JobsOptions } from "bullmq";
import { z } from "zod";

export type NotificationIds = (typeof notifications)[number]["id"];
export type NotificationPayloads = {
  [K in NotificationIds]: Extract<(typeof notifications)[number], { id: K }>["payload"];
};

interface CreateNotificationOptions<Id extends NotificationIds> extends JobsOptions {
  payload: z.infer<NotificationPayloads[Id]>;
  actorId?: string;
  idempotencyKey: string;
}

export const createNotification = async <Id extends NotificationIds>(
  notificationId: Id,
  { payload, idempotencyKey, actorId, ...options }: CreateNotificationOptions<Id>
) => {
  const notification = notifications.find((notification) => notification.id === notificationId);
  if (!notification) {
    throw new Error(`Notification ${notificationId} not found`);
  }

  await startSpan(
    {
      op: "queue.publish",
      name: "background-jobs-producer",
      attributes: {
        "messaging.message.id": idempotencyKey,
        "messaging.destination.name": "background-jobs",
        "messaging.message.body.size": JSON.stringify(payload).length,
      },
    },
    async () => {
      const { "sentry-trace": sentryTrace, baggage: sentryBaggage } = getTraceData();
      await backgroundJobs.add(
        `${notificationId}-${idempotencyKey}`,
        {
          payload,
          sentryTrace,
          sentryBaggage,
          timestamp: Date.now(),
          id: createId(),
          jobId: notificationId,
          notificationId,
          actorId,
        },
        options
      );
    }
  );
};
