import type { MemoryScope } from "@reintersect/agent-memory";
import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { AgentMemory, dedupeScopes, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import {
  AgentConversationContext,
  appendMemoryIds,
  REPOSITORY_FULL_NAME_DESCRIPTION,
  RepositoryFullName,
} from "@reintersect/background-jobs/ai/tools";
import { MemoryScheduling } from "@reintersect/background-jobs/services";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, type Cause, Clock, Effect, Option, Ref, Schema } from "effect";
import { BRANCH_MAX_CHARS, CodingAgentHost } from "#mcp/tools/codingSession";
import { renderRecallBlock } from "#mcp/utils/recallBlock";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 12;
const PROMPT_MAX_CHARS = 2000;

export const RecallForCodingSession = Tool.make("RecallForCodingSession", {
  description:
    "Bring back what Reintersect knows before a local coding session starts or on its first prompt: the repository's profile, the facts relevant to the prompt, and the person's own coding preferences, rendered as one block ready to hand to a coding agent. The Reintersect coding-agent plugin calls this from its hooks; you rarely need it yourself, SearchMemories answers a specific question better.",
  parameters: {
    prompt: Schema.propertySignature(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(PROMPT_MAX_CHARS)),
    ).annotations({
      description:
        "What the session is about: the first prompt, or a sentence such as 'starting a session in owner/name on branch main'.",
    }),
    repository: Schema.optional(RepositoryFullName).annotations({
      description: REPOSITORY_FULL_NAME_DESCRIPTION,
    }),
    branch: Schema.optional(Schema.Trim.pipe(Schema.maxLength(BRANCH_MAX_CHARS))).annotations({
      description: "The checked-out branch, when known.",
    }),
    host: Schema.optional(CodingAgentHost).annotations({
      description: "Which coding agent is asking: claudeCode, cursor, codex, or other.",
    }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, MAX_LIMIT))).annotations({
      description: `How many facts at most, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
    }),
  },
  success: Schema.Struct({
    context: Schema.String,
    memoryIds: Schema.Array(Schema.String),
  }),
  failure: Schema.Any,
  dependencies: [
    CurrentUser,
    AgentMemory,
    AgentConversationContext,
    MemoryRepositoryAccess,
    AnalyticsService,
    MemoryScheduling,
  ],
})
  .annotate(Tool.Title, "Recall For Coding Session")
  .annotate(InvocationStatus, {
    invoking: "Recalling team knowledge",
    invoked: "Recalled team knowledge",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const orEmpty = (message: string) =>
  Effect.catchAllCause((cause: Cause.Cause<unknown>) =>
    Effect.logWarning(message, { cause }).pipe(Effect.as([])),
  );

const repositoryIdFor = Effect.fn("mcp.recall.repositoryId")(function* (
  orgId: string,
  repository: string | undefined,
) {
  if (repository === undefined) return Option.none<string>();

  const access = yield* MemoryRepositoryAccess;

  return yield* access.repositoryIdByFullName({ fullName: repository, orgId });
});

export const RecallForCodingSessionLive = Effect.fn("mcp.RecallForCodingSessionLive")(function* ({
  prompt,
  repository,
  branch,
  host,
  limit,
}: Tool.Parameters<typeof RecallForCodingSession>): EffectToolFn<typeof RecallForCodingSession> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const memoryScheduling = yield* MemoryScheduling;
  const { memory } = yield* AgentConversationContext;

  const granted = yield* Ref.get(memory.allowedScopes);
  const repositoryId = yield* repositoryIdFor(user.orgId, repository);
  const repositoryScope = Option.map(
    repositoryId,
    (id): MemoryScope => ({
      kind: "repository",
      organizationId: user.orgId,
      repositoryId: id,
      repositoryFullName: repository ?? null,
    }),
  );
  const scopes = dedupeScopes([...granted, ...Option.toArray(repositoryScope)]);

  if (Array.isEmptyReadonlyArray(scopes)) return { context: "", memoryIds: [] };

  const profileScopes = [
    ...Array.filter(scopes, (scope) => scope.kind === "member"),
    ...Option.toArray(repositoryScope),
  ];
  const [profiles, facts] = yield* Effect.all(
    [
      agentMemory.profile
        .get({ scopes: profileScopes })
        .pipe(orEmpty("Could not load memory profiles for a coding session")),
      agentMemory
        .retrieve({ hops: 1, limit: limit ?? DEFAULT_LIMIT, query: prompt, scopes, subject: user })
        .pipe(orEmpty("Could not retrieve memories for a coding session")),
    ],
    { concurrency: 2 },
  );
  const memoryIds = facts.map(({ id }) => id);

  const usedAtMillis = yield* Clock.currentTimeMillis;

  yield* Ref.update(memory.record, appendMemoryIds("injectedIds", memoryIds));
  yield* memoryScheduling
    .scheduleMemoryReinforcement({
      memoryIds,
      organizationId: user.orgId,
      reason: "injected",
      streamId: "mcp-recall::",
      usedAtMillis,
    })
    .pipe(
      Effect.when(() => memoryIds.length > 0),
      orEmpty("Could not schedule reinforcement for a coding session recall"),
    );
  yield* analytics.forSubject(user).capture("coding_session_recalled", {
    host: host ?? "other",
    memory_count: memoryIds.length,
    profile_count: profiles.length,
    repository_id: Option.getOrUndefined(repositoryId),
    has_branch: branch !== undefined,
  });

  return { context: renderRecallBlock({ facts, profiles }), memoryIds };
});
