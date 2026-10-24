import type { ScheduleUnpromptedTurnOptions } from "./unpromptedTypes";
import { PrismaService } from "@reintersect/database";
import { Effect, HashSet, Layer, Option } from "effect";
import { circleAgentProactiveEnabled } from "#circleChat/proactive/spend";
import { GetQueueError } from "#exports/errors/index";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { connectedCircleIds } from "#services/connectedCircles";
import { poolUsable } from "./poolStatus";
import {
  CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID,
  CircleAgentUnpromptedScheduling,
  unpromptedJobKey,
} from "./unpromptedTypes";

export const UNPROMPTED_TURN_RETRY_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

const circleOpen = Effect.fn("circleAgent.unprompted.circleOpen")(function* ({
  organizationId,
  circleId,
}: Pick<ScheduleUnpromptedTurnOptions, "organizationId" | "circleId">) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findFirst({
      where: { id: circleId, orgId: organizationId, kind: "chat", external: false },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(team)) return false;

  const connected = yield* connectedCircleIds([circleId]);

  return !HashSet.has(connected, circleId);
});

export const unpromptedTurnAvailable = Effect.fn("circleAgent.unprompted.available")(
  function* (options: ScheduleUnpromptedTurnOptions) {
    if (!(yield* circleAgentProactiveEnabled)) return false;
    if (!(yield* circleOpen(options))) return false;

    return yield* poolUsable(options.organizationId);
  },
  (effect, { organizationId, circleId }) =>
    effect.pipe(
      Effect.catchTag("PrismaConnectionError", ({ _tag }) =>
        Effect.logWarning("Couldn't check whether an unprompted turn can run", {
          organizationId,
          circleId,
          errorTag: _tag,
        }).pipe(Effect.as(false)),
      ),
    ),
);

export const CircleAgentUnpromptedSchedulingLive = Layer.effect(
  CircleAgentUnpromptedScheduling,
  Effect.gen(function* () {
    const jobs = yield* BackgroundJobs;
    const services = yield* Effect.context<PrismaService>();

    const retained = Effect.fn("circleAgent.unprompted.retained")(function* (key: string) {
      const queue = yield* jobs.getQueue(CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID);
      const job = yield* Effect.tryPromise({
        try: () => queue.getJob(`${CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID}-${key}`),
        catch: (error) =>
          new GetQueueError({
            jobId: CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID,
            originalError: Option.fromNullable(error),
          }),
      });

      return Option.isSome(Option.fromNullable(job));
    });

    return {
      schedule: Effect.fn("circleAgent.scheduleUnpromptedTurn")(function* (
        options: ScheduleUnpromptedTurnOptions,
      ) {
        const key = unpromptedJobKey(options);
        const available = yield* unpromptedTurnAvailable(options).pipe(Effect.provide(services));

        yield* Effect.annotateCurrentSpan({
          "circle_agent.unprompted_kind": options.origin._tag,
          "circle_agent.circle_id": options.circleId,
          "circle_agent.unprompted_available": available,
        });

        if (!available) return "unavailable" as const;
        if (yield* retained(key)) return "duplicate" as const;

        yield* jobs(CIRCLE_AGENT_UNPROMPTED_TURN_JOB_ID, {
          payload: options,
          idempotencyKey: key,
          ...UNPROMPTED_TURN_RETRY_OPTIONS,
        });

        return "scheduled" as const;
      }),
    };
  }),
);
