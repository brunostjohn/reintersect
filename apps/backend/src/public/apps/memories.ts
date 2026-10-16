import type {
  ReintersectAppCreateMemoryPayloadSchema,
  ReintersectAppInstallPrincipal,
} from "@reintersect/api/apps";
import { createId } from "@paralleldrive/cuid2";
import { ReintersectAppCircleNotFoundError } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { appInstallReachesCircle } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { consumeTokenBudget } from "#public/rateLimit";
import { requireWorkspaceMember } from "./knowledgeTargets";
import { requireAppScope } from "./scopes";

export const APP_MEMORY_WRITES_PER_WINDOW = 60;
const APP_MEMORY_WRITE_WINDOW = Duration.minutes(1);
const APP_MEMORY_JOB_ATTEMPTS = 3;

const MEMORIES_UNAVAILABLE = "Memories are temporarily unavailable.";

const unavailable = () =>
  new ReintersectApiServiceUnavailableError(reintersectApiErrorFields(MEMORIES_UNAVAILABLE));

const requireReachableCircle = Effect.fn("appMemories.requireReachableCircle")(function* (
  principal: ReintersectAppInstallPrincipal,
  circleId: string,
) {
  const db = yield* PrismaService;

  const circle = yield* db.team.findFirst({
    where: { id: circleId, orgId: principal.workspaceId },
    select: { id: true, visibility: true, external: true },
  });
  const reachable = yield* Option.match(Option.fromNullable(circle), {
    onNone: () => Effect.succeed(false),
    onSome: (found) => appInstallReachesCircle({ installId: principal.installId, circle: found }),
  });

  if (!reachable) {
    return yield* new ReintersectAppCircleNotFoundError({
      ...reintersectApiErrorFields("The circle does not exist or this app cannot reach it.", [
        "circleId",
      ]),
      circleIds: [circleId],
    });
  }
});

export interface CreateAppMemoryOptions {
  readonly principal: ReintersectAppInstallPrincipal;
  readonly payload: typeof ReintersectAppCreateMemoryPayloadSchema.Type;
}

export const createAppMemory = Effect.fn("appMemories.create")(function* ({
  principal,
  payload,
}: CreateAppMemoryOptions) {
  const schedule = yield* BackgroundJobs;

  yield* requireAppScope(principal, "memories:write");
  yield* Option.match(Option.fromNullable(payload.circleId), {
    onNone: () => Effect.void,
    onSome: (circleId) => requireReachableCircle(principal, circleId),
  });
  yield* Option.match(Option.fromNullable(payload.about?.memberId), {
    onNone: () => Effect.void,
    onSome: (memberId) =>
      requireWorkspaceMember({
        workspaceId: principal.workspaceId,
        memberId,
        path: ["about", "memberId"],
      }),
  });
  yield* consumeTokenBudget({
    key: `apps:memories:${principal.installId}`,
    limit: APP_MEMORY_WRITES_PER_WINDOW,
    window: APP_MEMORY_WRITE_WINDOW,
    message: "This app wrote too many memories. Try again soon.",
    unavailableMessage: MEMORIES_UNAVAILABLE,
  });

  const nonce = createId();
  const requestedAt = new Date(yield* Clock.currentTimeMillis);

  yield* schedule("record-app-memory", {
    payload: {
      installId: principal.installId,
      nonce,
      text: payload.text,
      circleId: payload.circleId,
      aboutMemberId: payload.about?.memberId,
      source: payload.source,
      requestedAt,
    },
    idempotencyKey: nonce,
    attempts: APP_MEMORY_JOB_ATTEMPTS,
    backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
  }).pipe(
    Effect.tapError(({ _tag }) =>
      Effect.logWarning("Could not queue an app memory", { reason: _tag }),
    ),
    Effect.mapError(unavailable),
  );
});
