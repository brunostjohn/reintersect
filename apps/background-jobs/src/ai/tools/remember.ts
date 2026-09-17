import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory, MemoryKindSchema, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, Ref, Schema } from "effect";
import { RepositoryId } from "#ai/tools/coding/schemas";
import { AgentConversationContext, appendMemoryIds } from "#ai/tools/conversationContext";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import {
  grantResolvedScope,
  MemoryScopeArgument,
  presentArgument,
  requireConfidentialityRule,
  requireNoSensitiveValues,
  requireNoSentinel,
  resolveAboutMember,
  resolveScope,
} from "#ai/tools/memoryLib";
import {
  REPOSITORY_FULL_NAME_DESCRIPTION,
  RepositoryFullName,
  resolveRepositoryArgument,
} from "#ai/tools/memoryRepository";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";

const TEXT_MAX_CHARS = 600;

export const Remember = Tool.make("Remember", {
  description:
    'Write down one thing worth remembering after this conversation ends. Call it when someone asks you to remember something, states a standing preference, makes a commitment with a date, settles something the team should be able to look up later, or when you discover something durable about a repository you are working in. One self-contained fact per call, written so it still makes sense a year from now with nothing around it: name the people, systems, repositories, and dates rather than saying "they", "it", or "next week". Never store a passing mood, a one-off instruction for the task in front of you, something you only inferred, a secret value, or anything you were told in confidence. Personal facts belong to one person and only in their own conversations; Circle, repository and workspace facts are visible to everyone there, so write those only about how the team or the codebase works. Most of what matters is picked up on its own after the turn, so you rarely need this.',
  parameters: {
    text: Schema.propertySignature(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(TEXT_MAX_CHARS)),
    ).annotations({ description: "The fact, written so it stands on its own." }),
    kind: MemoryKindSchema.pipe(Schema.annotations({ description: "What kind of fact this is." })),
    scope: MemoryScopeArgument,
    circleId: Schema.optional(
      Schema.String.pipe(
        Schema.annotations({ description: "The Circle this belongs to, with scope circle." }),
      ),
    ),
    repositoryId: Schema.optional(
      RepositoryId.pipe(
        Schema.annotations({
          description: "The repository this belongs to, with scope repository.",
        }),
      ),
    ),
    repository: Schema.optional(RepositoryFullName).annotations({
      description: REPOSITORY_FULL_NAME_DESCRIPTION,
    }),
    aboutMemberId: Schema.optional(
      Schema.String.pipe(
        Schema.annotations({
          description:
            "The person the fact is about, when that isn't the person you are helping. Leave it out for the person you are helping, and never invent an id. A name is accepted and matched against the people in this workspace.",
        }),
      ),
    ),
  },
  success: Schema.Struct({
    remembered: Schema.Boolean,
    memoryId: Schema.optional(Schema.String),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    AgentMemory,
    AgentConversationContext,
    MemoryRepositoryAccess,
    GithubCoding,
    AnalyticsService,
    SearchSyncScheduler,
    PrismaService,
  ],
})
  .annotate(Tool.Title, "Remember")
  .annotate(InvocationStatus, { invoking: "Saving a memory", invoked: "Saved a memory" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

export const RememberLive = Effect.fn("ai.RememberLive")(function* ({
  text,
  kind,
  scope,
  circleId,
  repositoryId,
  repository,
  aboutMemberId,
}: Tool.Parameters<typeof Remember>): EffectToolFn<typeof Remember> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;
  const { conversationId, memory } = yield* AgentConversationContext;

  yield* requireNoSentinel(text);
  yield* requireNoSensitiveValues(text, memory.sensitiveValues);

  const resolvedRepositoryId = yield* resolveRepositoryArgument({ repository, repositoryId });
  const target = yield* resolveScope({
    scope,
    circleId: presentArgument(circleId),
    repositoryId: resolvedRepositoryId,
    context: memory,
    verify: "authoritative",
  });

  yield* requireConfidentialityRule({ kind, scope: target });

  const subjectMemberId = yield* resolveAboutMember({
    aboutMemberId: presentArgument(aboutMemberId),
    context: memory,
    kind,
    scope: target,
  });

  yield* grantResolvedScope(memory, target);

  const recordedAt = new Date(yield* Clock.currentTimeMillis);
  const authorMemberId = (yield* Ref.get(memory.attributionMemberId)) ?? user.memberId;
  const assistantMessageId = yield* Ref.get(memory.assistantMessageId);
  const conversationProvenance =
    conversationId === undefined
      ? []
      : [
          {
            source: {
              sourceKind: "agentConversation" as const,
              conversationId,
              userMessageId: memory.triggeringUserMessageId,
              assistantMessageId,
            },
            authorMemberId,
            observedAt: recordedAt,
            quote: null,
          },
        ];

  const result = yield* withSafeToolFailure(
    agentMemory.record({
      extractionVersion: null,
      organizationId: user.orgId,
      operations: [
        {
          operation: "add",
          memory: {
            scope: target,
            kind,
            text,
            salience: "core",
            aboutMemberId: subjectMemberId,
            validUntil: null,
            entities: [],
            relations: [],
            extractionVersion: null,
            recordedAt,
            provenance: [
              {
                source: {
                  sourceKind: "manual",
                  conversationId,
                  memberId: authorMemberId,
                  nonce: createId(),
                },
                authorMemberId,
                observedAt: recordedAt,
                quote: null,
              },
              ...conversationProvenance,
            ],
          },
        },
      ],
    }),
  );
  const added = Array.head(result.added);

  if (Option.isNone(added)) return { remembered: false };

  yield* Ref.update(memory.record, appendMemoryIds("rememberedIds", [added.value.id]));
  yield* searchSync.scheduleMemorySync(added.value.id).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not schedule the memory search sync", {
        cause,
        memoryId: added.value.id,
      }),
    ),
  );
  yield* analytics.forSubject(user).capture("agent_memory_remembered_manually", {
    conversation_id: conversationId,
    scope_kind: target.kind,
    kind,
    has_subject_member: subjectMemberId !== null,
    target_circle_id: target.kind === "circle" ? target.teamId : undefined,
    repository_id: target.kind === "repository" ? target.repositoryId : undefined,
  });

  return { remembered: true, memoryId: added.value.id };
});
