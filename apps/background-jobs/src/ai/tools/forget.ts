import type { MemoryScope } from "@reintersect/agent-memory";
import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { AgentMemory, MEMORY_ROW_SELECT, scopeKey, toMemoryRow } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser, currentUserSubject } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { endPromiseRequests } from "#activity/cancelRequests";
import { Audience, ToolAudience } from "#ai/tools/audience";
import {
  EntityId,
  optionalArgument,
  presentArgument,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { pairAudienceMemoryScope } from "#ai/tools/memoryAudience";
import { MEMORY_POLICY_GUIDANCE, memoryPolicyFailure } from "#ai/tools/memoryLib";
import { refreshProfilesPromptly } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const REASON_MAX_CHARS = 200;
const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;

const MEMORY_ID_DESCRIPTION =
  "The id of the fact to stop remembering, as shown beside that fact in what you were handed or returned by SearchMemories.";

export const Forget = Tool.make("Forget", {
  description:
    "Stop remembering one fact. Use it the moment someone says they don't want something remembered, or tells you a stored fact is wrong and gives you nothing to put in its place. Pass the id of the fact, which you get from the memory you were handed or from SearchMemories. It only removes facts you can see, and a personal fact can only be removed by the person it belongs to. Confirm in one short sentence and carry on; don't repeat the fact back to them on the way out.",
  parameters: {
    memoryId: EntityId.pipe(
      Schema.annotations({
        description: MEMORY_ID_DESCRIPTION,
        jsonSchema: { type: "string", description: MEMORY_ID_DESCRIPTION },
      }),
    ),
    reason: optionalArgument(
      Schema.Trim.pipe(Schema.maxLength(REASON_MAX_CHARS)),
      "Why it is going, in a few words.",
    ),
  },
  success: Schema.Struct({ forgotten: Schema.Boolean }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    AgentMemory,
    PrismaService,
    AnalyticsService,
    SearchSyncScheduler,
    MemoryScheduling,
  ],
})
  .annotate(Tool.Title, "Forget")
  .annotate(InvocationStatus, { invoking: "Forgetting a memory", invoked: "Forgot a memory" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

interface InAudienceOptions {
  readonly audience: Audience;
  readonly memoryId: string;
  readonly organizationId: string;
}

const inAudience = Effect.fn("ai.ForgetLive.inAudience")(function* ({
  audience,
  memoryId,
  organizationId,
}: InAudienceOptions) {
  const db = yield* PrismaService;

  const inScope = (scope: MemoryScope) =>
    withSafeToolFailure(
      db.agentMemory.findFirst({
        where: { id: memoryId, organizationId, scopeKey: scopeKey(scope) },
        select: { id: true },
      }),
    ).pipe(Effect.map((row) => Option.isSome(Option.fromNullable(row))));

  return yield* Audience.$match(audience, {
    Caller: () => Effect.succeed(true),
    Circle: ({ circleId }) => inScope({ kind: "circle", organizationId, teamId: circleId }),
    Pair: (pair) => inScope(pairAudienceMemoryScope({ organizationId, pair })),
  });
});

const forgetSurface = Audience.$match({
  Caller: () => "agent_tool" as const,
  Circle: () => "circle_agent" as const,
  Pair: () => "dm_agent" as const,
});

const pairScopes = (audience: Audience, organizationId: string) =>
  Audience.$match(audience, {
    Caller: () => Array.empty<MemoryScope>(),
    Circle: () => Array.empty<MemoryScope>(),
    Pair: (pair) => [pairAudienceMemoryScope({ organizationId, pair })],
  });

export const ForgetLive = Effect.fn("ai.ForgetLive")(function* ({
  memoryId,
  reason,
}: Tool.Parameters<typeof Forget>): EffectToolFn<typeof Forget> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;
  const audience = yield* ToolAudience;

  const id = presentArgument(memoryId);
  const surface = forgetSurface(audience);

  if (id === undefined) {
    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.forgetWithoutId);
  }

  if (!(yield* inAudience({ audience, memoryId: id, organizationId: user.orgId }))) {
    return { forgotten: false };
  }

  const subject = currentUserSubject(user);
  const forgotten = yield* withSafeToolFailure(
    agentMemory.forget({
      memoryIds: [id],
      reason: presentArgument(reason) ?? null,
      subject,
      surface,
      scopes: pairScopes(audience, user.orgId),
    }),
  );

  if (Array.isEmptyReadonlyArray(forgotten)) return { forgotten: false };

  yield* endPromiseRequests(forgotten).pipe(
    logAndIgnoreFailure({
      label: "Could not end the Activity requests of a forgotten memory",
      context: { memoryId: id },
    }),
  );

  yield* searchSync
    .scheduleMemorySync(id)
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not schedule the memory search sync", { cause, memoryId: id }),
      ),
    );

  const now = yield* Clock.currentTimeMillis;
  const row = yield* db.agentMemory.findUnique({ where: { id }, select: MEMORY_ROW_SELECT }).pipe(
    Effect.map(Option.fromNullable),
    Effect.map(Option.flatMap(toMemoryRow)),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not read the forgotten memory", {
        cause,
        memoryId: id,
      }).pipe(Effect.as(Option.none())),
    ),
  );

  yield* refreshProfilesPromptly(Option.toArray(Option.map(row, ({ scope }) => scope)));
  yield* Option.match(row, {
    onNone: () => Effect.void,
    onSome: (memory) =>
      analytics.forSubject(user).capture("agent_memory_forgotten", {
        forget_surface: surface,
        scope_kind: memory.scope.kind,
        kind: memory.kind,
        age_days: Math.floor((now - memory.createdAt.getTime()) / MILLIS_PER_DAY),
        repository_id: memory.scope.kind === "repository" ? memory.scope.repositoryId : undefined,
        $insert_id: `memory-forgotten-${memory.id}`,
      }),
  });

  return { forgotten: true };
});
