import { createInterface } from "node:readline";
import { BackgroundJobs, Notifications } from "@reintersect/background-jobs/services";
import { NotificationKeySchema } from "@reintersect/effect/schema";
import { Cause, Effect, Exit, Layer, ManagedRuntime, Match, Schema } from "effect";

const Id = Schema.NonEmptyString;

export const ActivitySeedRequestSchema = Schema.Union(
  Schema.TaggedStruct("addedToCircle", { circleId: Id, memberId: Id, actorId: Id, key: Id }),
  Schema.TaggedStruct("mentioned", { messageId: Id, memberId: Id, actorId: Id, key: Id }),
  Schema.TaggedStruct("followUpDue", { followUpId: Id, key: Id }),
  Schema.TaggedStruct("publishRequested", { requestId: Id, actorId: Id, key: Id }),
  Schema.TaggedStruct("removeNotifications", { deleteKey: NotificationKeySchema }),
  Schema.TaggedStruct("revokeCircleMember", { circleId: Id, memberId: Id, revokedAt: Schema.Int }),
);

export type ActivitySeedRequest = typeof ActivitySeedRequestSchema.Encoded;

const enqueue = Match.type<typeof ActivitySeedRequestSchema.Type>().pipe(
  Match.tagsExhaustive({
    addedToCircle: ({ circleId, memberId, actorId, key }) =>
      Effect.flatMap(Notifications, (notify) =>
        notify("added-to-circle", {
          payload: { teamId: circleId, memberId },
          idempotencyKey: key,
          actorId,
        }),
      ),
    mentioned: ({ messageId, memberId, actorId, key }) =>
      Effect.flatMap(Notifications, (notify) =>
        notify("person-mentioned-in-comment", {
          payload: { commentId: messageId, mentionedMemberId: memberId },
          idempotencyKey: key,
          actorId,
        }),
      ),
    followUpDue: ({ followUpId, key }) =>
      Effect.flatMap(Notifications, (notify) =>
        notify("follow-up-due", { payload: { followUpId }, idempotencyKey: key }),
      ),
    publishRequested: ({ requestId, actorId, key }) =>
      Effect.flatMap(Notifications, (notify) =>
        notify("app-publish-requested", { payload: { requestId }, idempotencyKey: key, actorId }),
      ),
    removeNotifications: ({ deleteKey }) =>
      Effect.flatMap(BackgroundJobs, (jobs) =>
        jobs.scheduleJob("remove-notifications", { payload: { deleteKey } }),
      ),
    revokeCircleMember: ({ circleId, memberId, revokedAt }) =>
      Effect.flatMap(BackgroundJobs, (jobs) =>
        jobs.scheduleJob("remove-circle-member-notifications", {
          payload: { revocations: [{ teamId: circleId, memberId }], revokedAt },
        }),
      ),
  }),
);

const SeedLive = Layer.mergeAll(Notifications.Default, BackgroundJobs.Default);

const SeedLine = Schema.Struct({ id: Id, request: ActivitySeedRequestSchema });

const SeedLineSchema = Schema.parseJson(SeedLine);

export type ActivitySeedLine = typeof SeedLine.Encoded;

export interface ActivitySeedReply {
  readonly id: string;
  readonly error: string | null;
}

const reply = (outcome: ActivitySeedReply | { readonly ready: true }) =>
  Effect.sync(() => process.stdout.write(`${JSON.stringify(outcome)}\n`));

const seedLine = (line: string) =>
  Effect.gen(function* () {
    const { id, request } = yield* Schema.decodeUnknown(SeedLineSchema)(line);
    const exit = yield* Effect.exit(enqueue(request));

    yield* reply({
      id,
      error: Exit.match(exit, { onFailure: Cause.pretty, onSuccess: () => null }),
    });
  });

if (import.meta.main) {
  const runtime = ManagedRuntime.make(SeedLive);
  const lines = createInterface({ input: process.stdin });

  await runtime.runPromise(reply({ ready: true }));
  lines.on("line", (line) => {
    void runtime.runPromise(seedLine(line));
  });
  lines.on("close", () => {
    void runtime.dispose().then(() => process.exit());
  });
}
