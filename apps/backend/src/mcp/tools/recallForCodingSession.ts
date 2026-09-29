import type { MemoryScope } from "@reintersect/agent-memory";
import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import {
  AgentMemory,
  dedupeScopes,
  MemoryRepositoryAccess,
  scopeKey as memoryScopeKey,
} from "@reintersect/agent-memory";
import {
  AgentConversationContext,
  REPOSITORY_FULL_NAME_DESCRIPTION,
  RepositoryFullName,
} from "@reintersect/background-jobs/ai/tools";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option, Ref, Schema } from "effect";
import { CodingRecallResult, CodingRecallTrigger } from "#mcp/tools/codingRecall";
import { BRANCH_MAX_CHARS, CodingAgentHost } from "#mcp/tools/codingSession";
import { renderRecallBlock } from "#mcp/utils/recallBlock";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 12;
const PROMPT_MAX_CHARS = 2000;

export const RecallForCodingSession = Tool.make("RecallForCodingSession", {
  description:
    "Bring back what Reintersect knows throughout a local coding session: the repository's profile, the facts relevant to the prompt, and the person's own coding preferences, rendered as one block ready to hand to a coding agent. The Reintersect coding-agent plugin calls this from its hooks; you rarely need it yourself, SearchMemories answers a specific question better.",
  parameters: {
    prompt: Schema.propertySignature(
      Schema.Trim.pipe(Schema.nonEmptyString(), Schema.maxLength(PROMPT_MAX_CHARS)),
    ).annotations({
      description:
        "What the session is about: the current task and recent relevant activity, or a sentence such as 'starting a session in owner/name on branch main'.",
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
    trigger: Schema.optional(CodingRecallTrigger).annotations({
      description:
        "The lifecycle event requesting memory: startup, prompt, background, compact, resume, or subagent.",
    }),
    knownMemoryIds: Schema.optional(
      Schema.Array(
        Schema.String.pipe(Schema.maxLength(256)).annotations({
          description: "An opaque memory identifier previously supplied to this session.",
        }),
      ).pipe(Schema.maxItems(256)),
    ).annotations({
      description:
        "Previously supplied memory identifiers to revalidate. Missing or inaccessible IDs are invalidated without disclosing their contents.",
    }),
    knownProfileKeys: Schema.optional(
      Schema.Array(Schema.String.pipe(Schema.maxLength(512))).pipe(Schema.maxItems(32)),
    ).annotations({
      description: "Profile keys previously supplied to this session, for revalidation.",
    }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, MAX_LIMIT))).annotations({
      description: `How many facts at most, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
    }),
  },
  success: CodingRecallResult,
  failure: Schema.Any,
  dependencies: [
    CurrentUser,
    AgentMemory,
    AgentConversationContext,
    MemoryRepositoryAccess,
    AnalyticsService,
    PrismaService,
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
  trigger,
  knownMemoryIds = [],
  knownProfileKeys = [],
}: Tool.Parameters<typeof RecallForCodingSession>): EffectToolFn<typeof RecallForCodingSession> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const db = yield* PrismaService;
  const { memory } = yield* AgentConversationContext;

  const startedAt = yield* Clock.currentTimeMillis;
  const scopeKey = `${user.orgId}:${user.memberId}`;
  const granted = yield* Ref.get(memory.allowedScopes);
  const repositoryResolution = yield* repositoryIdFor(user.orgId, repository).pipe(Effect.either);
  const repositoryId =
    repositoryResolution._tag === "Right" ? repositoryResolution.right : Option.none<string>();
  const degradedRepository = repositoryResolution._tag === "Left";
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

  if (Array.isEmptyReadonlyArray(granted))
    return {
      context: "",
      memoryIds: [],
      items: [],
      invalidatedMemoryIds: [],
      invalidatedProfileKeys: [],
      scopeKey,
      status: "partial",
    };

  const profileScopes = [
    ...Array.filter(scopes, (scope) => scope.kind === "member"),
    ...Option.toArray(repositoryScope),
  ];
  const [profiles, facts, current] = yield* Effect.all(
    [
      agentMemory.profile.get({ scopes: profileScopes }).pipe(Effect.option),
      agentMemory
        .retrieve({ hops: 1, limit: limit ?? DEFAULT_LIMIT, query: prompt, scopes, subject: user })
        .pipe(Effect.option),
      knownMemoryIds.length === 0
        ? Effect.succeed(Option.some([]))
        : db.agentMemory
            .findMany({
              where: {
                ...AGENT_MEMORY_CURRENT_WHERE,
                id: { in: [...knownMemoryIds] },
                scopeKey: { in: scopes.map(memoryScopeKey) },
                AND: [
                  agentMemoryAccessibleBy(user),
                  { OR: [{ validUntil: null }, { validUntil: { gt: new Date(startedAt) } }] },
                ],
              },
              select: { id: true },
            })
            .pipe(Effect.option),
    ],
    { concurrency: 3 },
  );
  const rendered = renderRecallBlock({
    facts: Option.getOrElse(facts, () => []),
    profiles: Option.getOrElse(profiles, () => []),
  });
  const invalidatedMemoryIds = Option.match(current, {
    onNone: () => [],
    onSome: (rows) =>
      degradedRepository ? [] : knownMemoryIds.filter((id) => !rows.some((row) => row.id === id)),
  });
  const invalidatedProfileKeys =
    !degradedRepository && Option.isSome(profiles)
      ? knownProfileKeys.filter(
          (key) => !rendered.items.some((item) => item.kind === "profile" && item.key === key),
        )
      : [];
  const status =
    !degradedRepository && Option.isSome(facts) && Option.isSome(profiles) && Option.isSome(current)
      ? "complete"
      : "partial";
  const completedAt = yield* Clock.currentTimeMillis;

  yield* analytics
    .forSubject(user)
    .capture("coding_session_recalled", {
      host: host ?? "other",
      memory_count: rendered.memoryIds.length,
      profile_count: rendered.items.filter((item) => item.kind === "profile").length,
      repository_id: Option.getOrUndefined(repositoryId),
      has_branch: branch !== undefined,
      trigger: trigger ?? "startup",
      outcome: status,
      context_chars: rendered.context.length,
      invalidated_count: invalidatedMemoryIds.length + invalidatedProfileKeys.length,
      duration_ms: completedAt - startedAt,
    })
    .pipe(Effect.ignore);

  return { ...rendered, invalidatedMemoryIds, invalidatedProfileKeys, scopeKey, status };
});
