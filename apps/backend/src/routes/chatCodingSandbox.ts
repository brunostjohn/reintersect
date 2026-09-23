import { BackgroundJobs } from "@reintersect/background-jobs";
import { agentConversationWritableBy, PrismaService } from "@reintersect/database";
import { SandboxWakeState } from "@reintersect/effect/codingTerminal";
import { GenericError, NotFoundError } from "@reintersect/effect/errors";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";

const WAKE_UNAVAILABLE_MESSAGE = "The coding environment can't be woken right now";
const WAKE_JOB_ATTEMPTS = 5;
const WAKE_JOB_BACKOFF = { type: "exponential", delay: 2000, jitter: 0.2 } as const;

const wakeUnavailable = () => new GenericError({ message: WAKE_UNAVAILABLE_MESSAGE });

interface WakeStoppedSandboxOptions {
  readonly conversationId: string;
  readonly sandboxId: string;
}

const wakeStoppedSandbox = Effect.fn("chat.codingSandbox.wakeStopped")(function* ({
  conversationId,
  sandboxId,
}: WakeStoppedSandboxOptions) {
  const db = yield* PrismaService;
  const { scheduleJob } = yield* BackgroundJobs;
  const { member, org, user } = yield* CurrentPaid;

  const now = yield* Clock.currentTimeMillis;
  const claimed = yield* db.memberAgentConversationCodingSandbox
    .updateMany({
      where: { id: sandboxId, state: "Stopped" },
      data: { state: "Provisioning", wakeFailedAt: null },
    })
    .pipe(Effect.mapError(wakeUnavailable));

  if (claimed.count === 0) {
    const current = yield* db.memberAgentConversationCodingSandbox
      .findUnique({ where: { id: sandboxId }, select: { state: true } })
      .pipe(Effect.mapError(wakeUnavailable));

    return yield* Option.fromNullable(current).pipe(
      Option.map(({ state }) => state),
      Option.filter(Schema.is(SandboxWakeState)),
      Option.match({
        onNone: () => Effect.fail(wakeUnavailable()),
        onSome: (state) => Effect.succeed({ state }),
      }),
    );
  }

  yield* scheduleJob("wake-coding-sandbox", {
    payload: { conversationId, memberId: member.id, orgId: org.id, userId: user.id },
    idempotencyKey: `wake-${conversationId}-${now}`,
    attempts: WAKE_JOB_ATTEMPTS,
    backoff: WAKE_JOB_BACKOFF,
  }).pipe(
    Effect.tapError(() =>
      db.memberAgentConversationCodingSandbox.updateMany({
        where: { id: sandboxId, state: "Provisioning" },
        data: { state: "Stopped", wakeFailedAt: new Date(now) },
      }),
    ),
    Effect.mapError(wakeUnavailable),
  );

  return { state: "Provisioning" as const };
});

export const wakeCodingSandbox = Effect.fn("chat.codingSandbox.wake")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const { member, org, user } = yield* CurrentPaid;

  const conversation = yield* db.memberAgentConversation
    .findFirst({
      where: {
        id: conversationId,
        AND: [agentConversationWritableBy({ memberId: member.id, orgId: org.id, userId: user.id })],
      },
      select: { codingSandbox: { select: { id: true, state: true } } },
    })
    .pipe(
      Effect.mapError(wakeUnavailable),
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new NotFoundError({ message: "Chat not found" })),
          onSome: Effect.succeed,
        }),
      ),
    );

  return yield* Option.fromNullable(conversation.codingSandbox).pipe(
    Option.match({
      onNone: () => Effect.fail(wakeUnavailable()),
      onSome: (sandbox) =>
        Match.value(sandbox.state).pipe(
          Match.when(Schema.is(SandboxWakeState), (state) => Effect.succeed({ state })),
          Match.when("Stopped", () =>
            wakeStoppedSandbox({ conversationId, sandboxId: sandbox.id }),
          ),
          Match.orElse(() => Effect.fail(wakeUnavailable())),
        ),
    }),
  );
});
