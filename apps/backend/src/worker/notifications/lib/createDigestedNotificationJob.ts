import { z, ZodObject } from "zod";
import type {
  CreateDigestedNotificationJobOptions,
  CreateDigestedNotificationJobReturn,
} from "./createNotificationJobTypes";
import { captureException, continueTrace, startSpan } from "@sentry/node";
import { Job } from "bullmq";
import {
  checkIfHasDigestKey,
  createDigestKeys,
  createNotifications,
  digestArrayKey,
  digestDateTimeKey,
  digestPayloadSchema,
  extract,
  saveEventIdxToAllMembers,
  scheduleFollowingJobs,
} from "./utils";
import { redis } from "@/worker/redis";
import { log } from "@/log";

export const createDigestedNotificationJob = <
  Id extends string,
  Validator extends ZodObject<T>,
  T extends z.ZodRawShape,
  Shape extends z.infer<Validator>,
>({
  id,
  payload,
  membersToNotify,
  digest,
  createFirst,
  createDigested,
  extractGroupId,
  extractId,
}: CreateDigestedNotificationJobOptions<
  Id,
  Validator,
  T,
  Shape
>): CreateDigestedNotificationJobReturn<Id, Validator, T, Shape> => ({
  id,
  isDigested: true,
  payload,
  first: {
    id: `${id}-first`,
    run: async (payload, actorId) => {
      const members = await extract(membersToNotify)(payload, actorId);
      const groupId = await extractGroupId(payload);
      const eventId = await extractId(payload);

      const groupedKey = `${digest.key}-${groupId}`;
      const hasDigestKey = await checkIfHasDigestKey(groupedKey, members);

      const membersToNotifyWithoutDigestKey = hasDigestKey
        .filter(({ hasDigestKey }) => !hasDigestKey)
        .map(({ memberId }) => memberId);
      const membersToNotifyWithDigestKey = hasDigestKey
        .filter(({ hasDigestKey }) => hasDigestKey)
        .map(({ memberId }) => memberId);

      log.debug(
        { membersToNotifyWithoutDigestKey, membersToNotifyWithDigestKey, hasDigestKey },
        "Members to notify"
      );

      const txn = redis.multi();

      if (membersToNotifyWithoutDigestKey.length > 0) {
        const firstNotification = await createFirst(payload);
        createDigestKeys(membersToNotifyWithoutDigestKey, groupedKey, txn);
        await createNotifications(
          membersToNotifyWithoutDigestKey,
          { ...firstNotification, notificationType: id },
          txn
        );
        await scheduleFollowingJobs(
          membersToNotifyWithoutDigestKey,
          `${id}-digested`,
          digest,
          payload
        );
      }

      if (membersToNotifyWithDigestKey.length > 0) {
        saveEventIdxToAllMembers(eventId, membersToNotifyWithDigestKey, groupedKey, txn);
      }

      const results = await txn.exec();
      results?.forEach(([err]) => {
        if (err) {
          captureException(err);
          log.error({ err }, "Failed to handle digests");
        }
      });
    },
    isJob: (jobId) => jobId.startsWith(id) && !jobId.startsWith(`${id}-digested`),
    parsePayload: (payloadUnknown) => payload.parse(payloadUnknown) as Shape,
    async runWrapped({
      data: { payload: payloadMaybe, id, timestamp, sentryTrace, sentryBaggage, jobId, actorId },
      attemptsMade,
    }: Job) {
      const payload = this.parsePayload(payloadMaybe);

      await continueTrace({ sentryTrace, baggage: sentryBaggage }, async () => {
        await startSpan({ name: "background-jobs-consumer" }, async (parent) => {
          await startSpan(
            {
              name: "background-jobs-consumer-run",
              op: "queue.process",
              attributes: {
                "messaging.message.id": id,
                "messaging.destination.name": jobId,
                "messaging.message.body.size": JSON.stringify(payload).length,
                "messaging.message.receive.latency": Date.now() - timestamp,
                "messaging.message.retry.count": attemptsMade,
              },
            },
            async () => {
              try {
                const returned = this.run(payload, actorId);
                if (returned instanceof Promise) {
                  await returned;
                }
                parent.setStatus({ code: 1, message: "ok" });
              } catch (error) {
                captureException(
                  error instanceof Error
                    ? error
                    : new Error(`Failed to run job ${id}`, { cause: error }),
                  {
                    extra: {
                      payload,
                      actorId,
                      jobId,
                      id,
                      timestamp,
                      sentryTrace,
                      sentryBaggage,
                    },
                    tags: {
                      "background-jobs.job.id": jobId,
                      "background-jobs.job.name": id,
                      "background-jobs.job.type": "digested-first",
                      "background-jobs.job.status": "failed",
                      "background-jobs.job.attempts": attemptsMade,
                    },
                  }
                );
                parent.setStatus({ code: 0, message: "failed" });
              }
            }
          );
        });
      });
    },
  },
  digested: {
    id: `${id}-digested`,
    payload: digestPayloadSchema,
    isDigested: true,
    run: async ({ memberId, digestKey, originalPayload }) => {
      try {
        const groupId = await extractGroupId(originalPayload);
        const groupedKey = `${digestKey}-${groupId}`;

        log.debug({ memberId, digestKey, originalPayload }, "Running digested notification");

        const txn = redis.multi();

        txn.lrange(digestArrayKey(memberId, groupedKey), 0, -1);
        txn.del(digestArrayKey(memberId, groupedKey));
        txn.del(digestDateTimeKey(memberId, groupedKey));

        const results = await txn.exec();
        log.debug({ results }, "Digested notification results");

        const [err, collectedEventIdx] = results?.[0] ?? [null, null];
        results?.forEach(([err]) => {
          if (err) {
            captureException(err);
            log.error({ err }, "Failed to get collected event idx");
          }
        });

        if (err || !collectedEventIdx) {
          log.error({ err }, "Failed to get collected event idx");
          return;
        }

        const eventIdx = collectedEventIdx as string[];

        const notification = await createDigested(originalPayload, eventIdx);

        await createNotifications([memberId], { ...notification, notificationType: id });
      } catch (error) {
        captureException(
          error instanceof Error ? error : new Error(`Failed to run job ${id}`, { cause: error }),
          {
            extra: {
              originalPayload,
              memberId,
              digestKey,
            },
            tags: {
              "background-jobs.job.id": `${id}-digested`,
              "background-jobs.job.name": id,
              "background-jobs.job.type": "digested-digested",
              "background-jobs.job.status": "failed",
            },
          }
        );
      }
    },
    isJob: (jobId) => jobId.startsWith(`${id}-digested`),
    parsePayload: (payloadUnknown) =>
      digestPayloadSchema.parse(payloadUnknown) as z.infer<typeof digestPayloadSchema>,
  },
});
