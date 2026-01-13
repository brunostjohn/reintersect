import { db } from "@/db";
import { backgroundJobs } from "@/worker/queue";
import { redis } from "@/worker/redis";
import { DigestOptions, Notification } from "./createNotificationJobTypes";
import { ChainableCommander } from "ioredis";
import { stringify } from "superjson";
import { z } from "zod";
import { Effect } from "effect";
import { PrismaService } from "@reintersect/database";

export const extract = <Shape>(
  potential:
    | ((payload: Shape, actorId?: string) => Promise<string[]>)
    | ((payload: Shape, actorId?: string) => string[])
    | string[]
) => {
  if (typeof potential === "function") {
    return potential;
  }
  return () => potential;
};

export const notificationKey = (memberId: string) => `reintersect::notifications::{${memberId}}`;
export const digestArrayKey = (memberId: string, digestKey: string) =>
  `reintersect::digests::{${digestKey}::${memberId}}`;
export const digestDateTimeKey = (memberId: string, digestKey: string) =>
  `reintersect::digests::{${digestKey}::${memberId}}::datetime`;

export const checkIfHasDigestKeySingle = (
  digestKey: string,
  memberId: string,
  pipeline: ChainableCommander
) => pipeline.get(digestDateTimeKey(memberId, digestKey));

export const checkIfHasDigestKey = async (digestKey: string, memberIds: string[]) => {
  const pipeline = redis.pipeline();
  memberIds.forEach((memberId) => checkIfHasDigestKeySingle(digestKey, memberId, pipeline));
  const hasDigestKey = (await pipeline.exec())?.map(([_e, result], index) => ({
    memberId: memberIds[index],
    hasDigestKey: !!(result as string),
  }));
  if (!hasDigestKey) {
    throw new Error("Failed to get hasDigestKey");
  }

  return hasDigestKey;
};

export const createNotifications = async (
  memberIds: string[],
  {
    body,
    subject,
    avatar,
    redirectUrl,
    data,
    notificationType,
    primaryAction,
    secondaryAction,
    tags,
    deleteKeys,
  }: Notification & { notificationType: string },
  txn?: ChainableCommander
) => {
  const { result: notifications } = await db.notification.createManyAndReturn({
    data: memberIds.map((memberId) => ({
      memberId,
      body,
      subject,
      avatar,
      redirectUrl,
      deleteKeys,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: data as any,
      notificationType,
      primaryActionLabel: primaryAction?.label,
      primaryActionUrl: primaryAction?.url,
      secondaryActionLabel: secondaryAction?.label,
      secondaryActionUrl: secondaryAction?.url,
      tags,
    })),
  });

  const pipeline = txn ?? redis.pipeline();

  notifications.forEach((notification) =>
    pipeline.publish(
      notificationKey(notification.memberId),
      stringify({
        type: "notification",
        notification,
      })
    )
  );

  if (!txn) await pipeline.exec();
};

export const deleteNotificationsByDeleteKey = Effect.fn("deleteNotificationsByDeleteKey")(
  function* (deleteKey: string) {
    const db = yield* PrismaService;

    const notifications = yield* db.notification.findMany({
      where: {
        deleteKeys: {
          has: deleteKey,
        },
      },
      select: {
        id: true,
      },
    });

    if (notifications.length === 0) {
      return;
    }

    const notificationIds = notifications.map(({ id }) => id);

    yield* db.notification.deleteMany({
      where: {
        id: {
          in: notificationIds,
        },
      },
    });

    return notificationIds;
  }
);

export const createDigestKeys = (
  memberIds: string[],
  digestKey: string,
  txn: ChainableCommander
) => {
  const timenow = Date.now();
  memberIds.forEach((memberId) => txn.set(digestDateTimeKey(memberId, digestKey), timenow));
};

const getMultiplier = (unit: "minutes" | "hours" | "days" | "seconds" | "weeks" | "months") => {
  if (unit === "minutes") {
    return 1000 * 60;
  }
  if (unit === "hours") {
    return 1000 * 60 * 60;
  }
  if (unit === "days") {
    return 1000 * 60 * 60 * 24;
  }
  if (unit === "seconds") {
    return 1000;
  }
  if (unit === "weeks") {
    return 1000 * 60 * 60 * 24 * 7;
  }
  if (unit === "months") {
    return 1000 * 60 * 60 * 24 * 30;
  }
  throw new Error("Invalid unit");
};

export const scheduleFollowingJobs = async (
  memberIds: string[],
  jobId: string,
  digest: DigestOptions,
  originalPayload: unknown
) => {
  await backgroundJobs.addBulk(
    memberIds.map((memberId) => ({
      name: `${jobId}-${memberId}`,
      data: {
        digestKey: digest.key,
        memberId,
        originalPayload: originalPayload,
      },
      opts: {
        delay: getMultiplier(digest.unit) * digest.amount,
        deduplication: {
          id: `${jobId}-${memberId}`,
        },
      },
    }))
  );
};

export const saveEventIdx = (
  eventIdx: string[] | string,
  memberId: string,
  digestKey: string,
  txn: ChainableCommander
) => {
  txn.lpush(
    digestArrayKey(memberId, digestKey),
    ...(Array.isArray(eventIdx) ? eventIdx : [eventIdx])
  );
};

export const saveEventIdxToAllMembers = (
  eventIdx: string[] | string,
  memberIds: string[],
  digestKey: string,
  txn: ChainableCommander
) => {
  memberIds.forEach((memberId) => saveEventIdx(eventIdx, memberId, digestKey, txn));
};

export const digestPayloadSchema = z.object({
  memberId: z.string(),
  digestKey: z.string(),
  originalPayload: z.any(),
});
