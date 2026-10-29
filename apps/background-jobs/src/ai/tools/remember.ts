import type { MemoryKind, MemoryProvenanceInput, MemoryScope } from "@reintersect/agent-memory";
import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import {
  AgentMemory,
  DUE_MEMORY_KINDS,
  MemoryKindSchema,
  MemoryRepositoryAccess,
} from "@reintersect/agent-memory";
import { MemoryDateSchema } from "@reintersect/agent-memory/extraction";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Array, Clock, type Data, Effect, Option, Ref, Schema } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { requireWithinChatReaders } from "#ai/tools/chatReaders";
import { RepositoryId } from "#ai/tools/coding/schemas";
import { AgentConversationContext, appendMemoryIds } from "#ai/tools/conversationContext";
import {
  optionalArgument,
  presentArgument,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import {
  grantResolvedScope,
  MEMORY_POLICY_GUIDANCE,
  MemoryScopeArgument,
  MemoryScopeName,
  memoryPolicyFailure,
  type ResolveScopeOptions,
  requireConfidentialityRule,
  requireMemoryWritable,
  requireNoSensitiveValues,
  requireNoSentinel,
  resolveAboutMember,
  resolveScope,
} from "#ai/tools/memoryLib";
import {
  helpedMemberName,
  memberCircleOptions,
  namesPerson,
  PromotableOffer,
  promotableOffer,
  sharedShapedMemory,
  statesPersonStanding,
} from "#ai/tools/memoryPromotion";
import {
  REPOSITORY_FULL_NAME_DESCRIPTION,
  RepositoryFullName,
  resolveRepositoryArgument,
} from "#ai/tools/memoryRepository";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";

const TEXT_MAX_CHARS = 600;

const TEXT_DESCRIPTION = "The fact, written so it stands on its own.";

const SHARE_DESCRIPTION =
  "Set true only when the person asked for this to be shared with a Circle or the workspace. In a private conversation the fact is kept in their own memory without it.";

const optionalFlag = (description: string) =>
  Schema.optionalToOptional(
    Schema.NullishOr(
      Schema.Boolean.annotations({ description, jsonSchema: { type: "boolean", description } }),
    ),
    Schema.Boolean,
    { decode: (value) => Option.flatMapNullable(value, (flag) => flag), encode: (value) => value },
  ).annotations({ description });

export const Remember = Tool.make("Remember", {
  description:
    'Write down one thing worth remembering after this conversation ends. Call it when someone asks you to remember something, states a standing preference, makes a commitment with a date, settles something the team should be able to look up later, or when you discover something durable about a repository you are working in. One self-contained fact per call, written so it still makes sense a year from now with nothing around it: name the people, systems, repositories, and dates rather than saying "they", "it", or "next week". Never store a passing mood, a one-off instruction for the task in front of you, something you only inferred, a secret value, or anything you were told in confidence. Personal facts belong to one person and live only in their own memory; Circle, repository and workspace facts are visible to everyone there, so write those only about how the team or the codebase works. In a private conversation a Circle or workspace fact is kept in the own memory of the person you are helping unless they asked for it to be shared, and the result says where it landed and whether to offer to share it. Most of what matters is picked up on its own after the turn, so you rarely need this.',
  parameters: {
    text: Schema.Trim.pipe(
      Schema.nonEmptyString(),
      Schema.maxLength(TEXT_MAX_CHARS),
      Schema.annotations({
        description: TEXT_DESCRIPTION,
        jsonSchema: { type: "string", description: TEXT_DESCRIPTION },
      }),
    ),
    kind: MemoryKindSchema.pipe(Schema.annotations({ description: "What kind of fact this is." })),
    scope: MemoryScopeArgument,
    circleId: optionalArgument(Schema.String, "The Circle this belongs to, with scope circle."),
    repositoryId: optionalArgument(
      RepositoryId,
      "The repository this belongs to, with scope repository.",
    ),
    repository: optionalArgument(RepositoryFullName, REPOSITORY_FULL_NAME_DESCRIPTION),
    aboutMemberId: optionalArgument(
      Schema.String,
      "The person the fact is about, when that isn't the person you are helping. Leave it out for the person you are helping, and never invent an id: on a Circle or workspace fact about their standing in the team the subject is filled in for you. A name is accepted and matched against the people in this workspace.",
    ),
    dueOn: optionalArgument(
      Schema.String,
      "When a commitment or a work_state is due, as a real calendar day in YYYY-MM-DD. Leave it out for every other kind and when no date was given.",
    ),
    share: optionalFlag(SHARE_DESCRIPTION),
  },
  success: Schema.Struct({
    remembered: Schema.Boolean,
    memoryId: Schema.optional(Schema.String),
    storedScope: MemoryScopeName,
    promotable: Schema.optional(PromotableOffer),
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

const resolveDueAt = (dueOn: string | undefined, kind: MemoryKind) =>
  Option.match(Option.fromNullable(dueOn), {
    onNone: () => Effect.succeed(null),
    onSome: (date) =>
      Array.contains(DUE_MEMORY_KINDS, kind)
        ? Option.match(Schema.decodeUnknownOption(MemoryDateSchema)(date), {
            onNone: () => Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.dueOnFormat)),
            onSome: (day) => Effect.succeed(new Date(`${day}T00:00:00.000Z`)),
          })
        : Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.dueOnUnsupported)),
  });

interface KeptPrivateOptions {
  readonly privateConversation: boolean;
  readonly scope: typeof MemoryScopeName.Type;
  readonly share: boolean | undefined;
}

interface HelpedMemberSubjectOptions {
  readonly aboutMemberId: string | undefined;
  readonly kind: MemoryKind;
  readonly memberId: string;
  readonly scope: MemoryScope;
  readonly text: string;
}

const keptPrivate = ({ privateConversation, scope, share }: KeptPrivateOptions) =>
  privateConversation && share !== true && (scope === "circle" || scope === "workspace");

const helpedMemberSubject = Effect.fn("ai.RememberLive.helpedMemberSubject")(function* ({
  aboutMemberId,
  kind,
  memberId,
  scope,
  text,
}: HelpedMemberSubjectOptions) {
  if (aboutMemberId !== undefined) return null;
  if (scope.kind !== "circle" && scope.kind !== "workspace") return null;
  if (!statesPersonStanding({ kind, text })) return null;

  const name = yield* helpedMemberName();

  return Option.match(name, {
    onNone: () => null,
    onSome: (display) => (namesPerson(text, display) ? memberId : null),
  });
});

interface CircleTargetOptions {
  readonly audience: Audience;
  readonly circleId: string | undefined;
  readonly scope: typeof MemoryScopeName.Type;
}

const circleTargetId = ({ audience, circleId, scope }: CircleTargetOptions) =>
  Audience.$match(audience, {
    Caller: () => Effect.succeed(circleId),
    Circle: (circle) =>
      Effect.if(scope === "circle" && (circleId === undefined || circleId === circle.circleId), {
        onTrue: () => Effect.succeed<string | undefined>(circle.circleId),
        onFalse: () =>
          Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.rememberOutsideCircle)),
      }),
    Pair: () =>
      Effect.if(scope === "pair", {
        onTrue: () => Effect.void,
        onFalse: () => Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.rememberOutsidePair)),
      }).pipe(Effect.as(undefined)),
  });

interface CircleRequestProvenanceOptions {
  readonly authorMemberId: string;
  readonly circle: Data.TaggedEnum.Value<Audience, "Circle">;
  readonly recordedAt: Date;
}

const circleRequestProvenance = ({
  authorMemberId,
  circle,
  recordedAt,
}: CircleRequestProvenanceOptions) =>
  ({
    source: Option.match(circle.sourceReplyId, {
      onNone: () => ({ sourceKind: "post" as const, postId: circle.sourcePostId }),
      onSome: (replyId) => ({
        sourceKind: "reply" as const,
        postId: circle.sourcePostId,
        replyId,
      }),
    }),
    authorMemberId,
    observedAt: recordedAt,
    quote: null,
  }) satisfies MemoryProvenanceInput;

export const RememberLive = Effect.fn("ai.RememberLive")(function* ({
  text,
  kind,
  scope,
  circleId,
  repositoryId,
  repository,
  aboutMemberId,
  dueOn,
  share,
}: Omit<Tool.Parameters<typeof Remember>, "scope"> &
  Pick<ResolveScopeOptions, "scope">): EffectToolFn<typeof Remember> {
  const user = yield* CurrentUser;
  const agentMemory = yield* AgentMemory;
  const analytics = yield* AnalyticsService;
  const searchSync = yield* SearchSyncScheduler;
  const { conversationId, memory } = yield* AgentConversationContext;
  const audience = yield* ToolAudience;

  yield* requireMemoryWritable(memory);
  yield* requireNoSentinel(text);
  yield* requireNoSensitiveValues(text, memory.sensitiveValues);

  const targetCircleId = yield* circleTargetId({
    audience,
    circleId: presentArgument(circleId),
    scope,
  });
  const requestedScope = keptPrivate({
    privateConversation: memory.privateConversation,
    scope,
    share,
  })
    ? "personal"
    : scope;
  const resolvedRepositoryId = yield* resolveRepositoryArgument({ repository, repositoryId });
  const target = yield* resolveScope({
    scope: requestedScope,
    circleId: targetCircleId,
    repositoryId: resolvedRepositoryId,
    context: memory,
    verify: "authoritative",
    purpose: "write",
  });

  yield* requireConfidentialityRule({ kind, scope: target });
  yield* requireWithinChatReaders(target);

  const dueAt = yield* resolveDueAt(presentArgument(dueOn), kind);

  const resolvedSubject = yield* resolveAboutMember({
    aboutMemberId: presentArgument(aboutMemberId),
    context: memory,
    kind,
    scope: target,
  });
  const subjectMemberId =
    resolvedSubject ??
    (yield* helpedMemberSubject({
      aboutMemberId: presentArgument(aboutMemberId),
      kind,
      memberId: user.memberId,
      scope: target,
      text,
    }));

  yield* grantResolvedScope(memory, target);

  const recordedAt = new Date(yield* Clock.currentTimeMillis);
  const authorMemberId = (yield* Ref.get(memory.attributionMemberId)) ?? user.memberId;
  const assistantMessageId = yield* Ref.get(memory.assistantMessageId);
  const manualProvenance = {
    source: {
      sourceKind: "manual" as const,
      conversationId,
      memberId: authorMemberId,
      nonce: createId(),
    },
    authorMemberId,
    observedAt: recordedAt,
    quote: null,
  } satisfies MemoryProvenanceInput;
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
            dueAt,
            tag: null,
            entities: [],
            relations: [],
            extractionVersion: null,
            recordedAt,
            provenance: Audience.$match(audience, {
              Caller: () => [manualProvenance, ...conversationProvenance],
              Circle: (circle) => [circleRequestProvenance({ authorMemberId, circle, recordedAt })],
              Pair: ({ sourceMessageId }) => [
                {
                  source: {
                    sourceKind: "directMessage" as const,
                    memberChatMessageId: sourceMessageId,
                  },
                  authorMemberId,
                  observedAt: recordedAt,
                  quote: null,
                } satisfies MemoryProvenanceInput,
              ],
            }),
          },
        },
      ],
    }),
  );
  const added = Array.head(result.added);
  const storedScope = requestedScope;

  if (Option.isNone(added)) return { remembered: false, storedScope };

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
    remember_surface: Audience.$match(audience, {
      Caller: () => undefined,
      Circle: () => "circle_agent" as const,
      Pair: () => "dm_agent" as const,
    }),
  });

  const offerable =
    conversationId !== undefined &&
    memory.privateConversation &&
    target.kind === "member" &&
    sharedShapedMemory({ kind, text });

  if (!offerable) return { remembered: true, memoryId: added.value.id, storedScope };

  const circles = yield* memberCircleOptions();

  return {
    remembered: true,
    memoryId: added.value.id,
    storedScope,
    promotable: promotableOffer({ circles, memoryId: added.value.id }),
  };
});
