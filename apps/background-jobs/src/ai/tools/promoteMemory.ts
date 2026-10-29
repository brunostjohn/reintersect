import type { MemoryScopeCircle, MemoryScopeWorkspace } from "@reintersect/agent-memory";
import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { AgentMemory } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser, currentUserSubject } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref, Schema } from "effect";
import { requireWithinChatReaders } from "#ai/tools/chatReaders";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import {
  EntityId,
  optionalArgument,
  presentArgument,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { MemoryScopeName, memoryPolicyFailure, requireMemoryWritable } from "#ai/tools/memoryLib";
import { statesPersonStanding } from "#ai/tools/memoryPromotion";
import { refreshProfilesPromptly } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";

const MEMORY_ID_DESCRIPTION =
  "The id of the fact to share, as returned by Remember when it offered to share it.";

const SCOPE_DESCRIPTION = "Who the fact becomes visible to: one Circle, or everyone here.";

export const PROMOTE_GUIDANCE = {
  withoutId: "Give the id Remember returned with the offer to share it.",
  withoutCircle: "Name the Circle with circleId, one of the ones you offered.",
  circleNotTheirs: "They aren't in that Circle, so the fact can't go there.",
  workspaceDenied: "You can't write workspace memory from this conversation.",
  notOwn:
    "That fact isn't theirs to share: it isn't in their own memory, or it has already moved on.",
  personalKind:
    "A personal fact never leaves the person it belongs to. Leave this one where it is.",
  alreadyThere: "That scope already holds the same fact, so there is nothing to share.",
} as const;

export const PromoteMemory = Tool.make("PromoteMemory", {
  description:
    "Share one fact the person keeps in their own memory with a Circle or with the whole workspace, once they have said where it should go. Remember hands you the id and the Circles to offer, and the answer comes back from the multiChoice prompt, so never call this on your own initiative. It moves the fact rather than copying it, so their own memory no longer holds it. Confirm in one short sentence and carry on.",
  parameters: {
    memoryId: EntityId.pipe(
      Schema.annotations({
        description: MEMORY_ID_DESCRIPTION,
        jsonSchema: { type: "string", description: MEMORY_ID_DESCRIPTION },
      }),
    ),
    scope: Schema.Literal("circle", "workspace").pipe(
      Schema.annotations({ description: SCOPE_DESCRIPTION }),
    ),
    circleId: optionalArgument(Schema.String, "The Circle to share it with, with scope circle."),
  },
  success: Schema.Struct({
    promoted: Schema.Boolean,
    scope: MemoryScopeName,
    circleId: Schema.optional(Schema.String),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    AgentMemory,
    AgentConversationContext,
    AnalyticsService,
    SearchSyncScheduler,
    PrismaService,
    MemoryScheduling,
  ],
})
  .annotate(Tool.Title, "Promote Memory")
  .annotate(InvocationStatus, { invoking: "Sharing a memory", invoked: "Shared a memory" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const PromoteMemoryLive = Effect.fn("ai.PromoteMemoryLive")(function* ({
  memoryId,
  scope,
  circleId,
}: Tool.Parameters<typeof PromoteMemory>): EffectToolFn<typeof PromoteMemory> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;
  const db = yield* PrismaService;
  const { memory } = yield* AgentConversationContext;

  yield* requireMemoryWritable(memory);

  const id = presentArgument(memoryId);
  const circle = presentArgument(circleId);

  if (id === undefined) return yield* memoryPolicyFailure(PROMOTE_GUIDANCE.withoutId);
  if (scope === "circle" && circle === undefined) {
    return yield* memoryPolicyFailure(PROMOTE_GUIDANCE.withoutCircle);
  }

  const allowed = yield* Ref.get(memory.allowedScopes);
  const targetScope: Option.Option<MemoryScopeCircle | MemoryScopeWorkspace> = Array.findFirst(
    allowed,
    (candidate): candidate is MemoryScopeCircle | MemoryScopeWorkspace =>
      scope === "workspace"
        ? candidate.kind === "workspace"
        : candidate.kind === "circle" && candidate.teamId === circle,
  );

  if (Option.isNone(targetScope)) {
    return yield* memoryPolicyFailure(
      scope === "workspace" ? PROMOTE_GUIDANCE.workspaceDenied : PROMOTE_GUIDANCE.circleNotTheirs,
    );
  }

  yield* requireWithinChatReaders(targetScope.value);

  const row = yield* withSafeToolFailure(
    db.agentMemory.findFirst({
      where: {
        id,
        organizationId: user.orgId,
        scopeKind: "member",
        memberId: user.memberId,
        ...AGENT_MEMORY_CURRENT_WHERE,
      },
      select: { kind: true, text: true, aboutMemberId: true },
    }),
  ).pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(row)) return yield* memoryPolicyFailure(PROMOTE_GUIDANCE.notOwn);
  if (row.value.kind === "personal") {
    return yield* memoryPolicyFailure(PROMOTE_GUIDANCE.personalKind);
  }

  const { aboutMemberId, kind, text } = row.value;
  const outcome = yield* withSafeToolFailure(
    agentMemory
      .rescope({
        aboutMemberId:
          aboutMemberId ?? (statesPersonStanding({ kind, text }) ? user.memberId : null),
        memoryId: id,
        scope: targetScope.value,
        subject: currentUserSubject(user),
      })
      .pipe(
        Effect.catchTags({
          MemoryAlreadyInScopeError: ({ existingMemoryId }) =>
            Effect.succeed({
              refused: `${PROMOTE_GUIDANCE.alreadyThere} It is there as ${existingMemoryId}.`,
            }),
          MemoryNotFoundError: () => Effect.succeed({ refused: PROMOTE_GUIDANCE.notOwn }),
        }),
      ),
  );

  if ("refused" in outcome) return yield* memoryPolicyFailure(outcome.refused);

  yield* searchSync
    .scheduleMemorySync(id)
    .pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not schedule the memory search sync", { cause, memoryId: id }),
      ),
    );
  yield* refreshProfilesPromptly([outcome.previousScope, outcome.scope]);
  yield* analytics.forSubject(user).capture("memory_promoted", {
    kind: outcome.kind,
    from_scope: "member",
    to_scope: scope,
    source: "agent",
  });

  return {
    promoted: true,
    scope,
    circleId: targetScope.value.kind === "circle" ? targetScope.value.teamId : undefined,
  };
});
