import type { WaitlistStreamEvent } from "@reintersect/effect/workspaceAccess";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option } from "effect";

const approvalTime = Effect.fn("workspaceAccess.waitlistApprovalTime")(function* (
  waitlistId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.waitlist.findUnique({
    where: { id: waitlistId },
    select: { acceptedAt: true },
  });

  return Option.fromNullable(row).pipe(
    Option.flatMapNullable(({ acceptedAt }) => acceptedAt),
    Option.map((acceptedAt) => `${acceptedAt.getTime()}`),
  );
});

const idempotencyDiscriminator = ({ waitlistId, event }: WaitlistStreamEvent) =>
  Match.valueTags(event, {
    joined: () => Effect.succeedSome("1"),
    account_created: () => Effect.succeedSome("1"),
    approved: () => approvalTime(waitlistId),
    youre_in_sent: () => Effect.map(Clock.currentTimeMillis, (millis) => Option.some(`${millis}`)),
    workspace_created: ({ organizationId }) => Effect.succeedSome(organizationId),
  });

export const scheduleWaitlistStreamEvent = Effect.fn("workspaceAccess.scheduleWaitlistStreamEvent")(
  function* (payload: WaitlistStreamEvent) {
    const schedule = yield* BackgroundJobs;

    const discriminator = yield* idempotencyDiscriminator(payload);

    if (Option.isNone(discriminator)) {
      return yield* Effect.logWarning("Skipped a waitlist approval event without an approval", {
        waitlistId: payload.waitlistId,
      });
    }

    yield* schedule("post-waitlist-stream-event", {
      payload,
      idempotencyKey: `waitlist:${payload.waitlistId}:${payload.event._tag}:${discriminator.value}`,
    });
  },
  (effect, payload) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to schedule the waitlist stream event",
        context: { waitlistId: payload.waitlistId, event: payload.event._tag },
      }),
    ),
);
