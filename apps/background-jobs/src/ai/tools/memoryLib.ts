import type {
  MemoryKind,
  MemoryRelation,
  MemoryScope,
  RetrievedMemory,
} from "@reintersect/agent-memory";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { MemorySourceVisibility } from "#ai/tools/memoryAudience";
import {
  containsSecretShape,
  MemoryKindSchema,
  MemoryRepositoryAccess,
  scopeKey,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { containsSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Match, Option, Ref, Schema } from "effect";
import { loadActiveMemberNames, resolveUniqueMemberName } from "#ai/memberNames";
import { memoryFactText } from "#ai/memoryBlockRender";
import { promptMemoryText } from "#ai/prompts/index";
import { ToolAudience } from "#ai/tools/audience";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { circleScopeRefusal } from "#ai/tools/memoryAudience";
import { GithubCoding } from "#services/githubCoding";

export const MEMORY_POLICY_GUIDANCE = {
  personalInShared:
    "Personal memory can't be read in a shared conversation, so don't refer to it here. A personal fact the person asking states about themselves can still be saved to their own memory with Remember and scope personal.",
  personalForAnotherPerson:
    "Only the person whose message you are answering can save to their own memory from a shared conversation. Ask them to say it themselves, or to save it from a private conversation.",
  circleWithoutId: "Name the Circle with circleId. GetCircles lists the ones you can see.",
  circleOutsideConversation:
    "Not everyone in this conversation is in that Circle, so its memory isn't available from here.",
  widerThanSharedChat:
    "Some of the people who'd see that memory can't read this conversation, so it isn't saved. Keep a fact the person asking states about themselves in their own memory with scope personal, remember it for a Circle this conversation is shared with, or ask them to save it from a private conversation.",
  circleOutsideCircle:
    "Everyone in this Circle reads your reply, so you can read the memory of this Circle, the workspace and the workspace's public Circles here, not that Circle's. Anything you remember is saved to this Circle.",
  repositoryUnavailable:
    "That repository isn't available to this workspace, so you can't write to its memory from here.",
  workspaceDenied: "You can't write workspace memory from this conversation.",
  connectedCircleOnly:
    "This conversation is in a Circle shared with another organisation, so only that Circle's memory is available here.",
  connectedCircleWrite:
    "This conversation is in a Circle shared with another organisation, so you can't save or share memory from here.",
  personalOutsideMember:
    "Circle, repository and workspace memory is for how the team works, not for facts about a person. Keep this one personal or leave it out.",
  sentinel:
    "That text contains a character Reintersect reserves for its own use. Write it again without it.",
  nonParticipantSubject:
    "That person isn't taking part in this conversation, so you can't record something about them here.",
  forgetWithoutId: "Give the id shown with the fact, or search for it first.",
  dueOnUnsupported:
    "Only a commitment or a work_state carries a due date. Leave dueOn out for this kind.",
  dueOnFormat:
    "Write the due date as a real calendar day in YYYY-MM-DD, such as 2026-09-25, or leave dueOn out when no date was given.",
  secretValue:
    "That text carries a secret value. Write the fact without it: name the variable or token and what it is for, never its value.",
  personalInCircle:
    "Everyone in this Circle reads your reply, so you can read the memory of this Circle, the workspace and the workspace's public Circles here, never anyone's personal memory.",
  repositoryInCircle:
    "Everyone in this Circle reads your reply, so you can read the memory of this Circle, the workspace and the workspace's public Circles here, not repository memory.",
  rememberOutsideCircle:
    "You can only remember something for this Circle here. Use scope circle for this Circle, and ask them to save anything else from a private conversation.",
  personalInPair:
    "Both people in this direct conversation read your reply, so only what the two of them share is available here, never anyone's personal memory.",
  repositoryInPair:
    "Both people in this direct conversation read your reply, so repository memory isn't available here.",
  circleOutsidePair:
    "Not both people in this direct conversation are in that Circle, so its memory isn't available here.",
  rememberOutsidePair:
    "From a direct conversation you can only remember something for the two people in it. Use scope pair, and ask them to save anything else from a Circle or a private conversation.",
  pairOutsideDirect:
    "The memory two people share only exists inside their direct conversation, so scope pair isn't available here. Use personal, circle, workspace or repository.",
} as const;

export const MemoryScopeName = Schema.Literal(
  "personal",
  "circle",
  "workspace",
  "repository",
  "pair",
);

export const MemoryScopeArgument = Schema.Literal(
  "personal",
  "circle",
  "workspace",
  "repository",
).pipe(Schema.annotations({ description: "Which memory the fact belongs to." }));

export const MemoryFactOutput = Schema.Struct({
  memoryId: Schema.String,
  text: Schema.String,
  kind: MemoryKindSchema,
  scope: MemoryScopeName,
  circleId: Schema.optional(Schema.String),
  repository: Schema.optional(Schema.String),
  aboutMemberId: Schema.optional(Schema.String),
  recordedAt: Schema.Date,
  learnedIn: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
});

export const MemoryRelationOutput = Schema.Struct({
  subject: Schema.String,
  relation: Schema.String,
  object: Schema.String,
  memoryId: Schema.String,
  scope: MemoryScopeName,
  hop: Schema.optional(Schema.Literal(1, 2)),
});

const scopeArgumentOf = Match.type<MemoryScope>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: () => "personal" as const,
    circle: () => "circle" as const,
    workspace: () => "workspace" as const,
    repository: () => "repository" as const,
    pair: () => "pair" as const,
  }),
);

export interface MemoryFactOutputOptions {
  readonly fact: RetrievedMemory;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly sources: MemorySourceVisibility;
}

export const toMemoryFactOutput = ({ fact, sensitiveValues, sources }: MemoryFactOutputOptions) => {
  const source = Option.filter(Array.head(fact.sources), () => sources === "include");

  return {
    memoryId: fact.id,
    text: memoryFactText(fact, { sensitiveValues, sources }),
    kind: fact.kind,
    scope: scopeArgumentOf(fact.scope),
    circleId: fact.scope.kind === "circle" ? fact.scope.teamId : undefined,
    repository:
      fact.scope.kind === "repository"
        ? (fact.scope.repositoryFullName ?? fact.scope.repositoryId)
        : undefined,
    aboutMemberId: fact.aboutMemberId ?? undefined,
    recordedAt: fact.createdAt,
    learnedIn: Option.getOrUndefined(
      Option.map(source, ({ label }) => promptMemoryText(redactSecrets(label, sensitiveValues))),
    ),
    url: Option.getOrUndefined(
      Option.flatMap(source, ({ permalink }) => Option.fromNullable(permalink)),
    ),
  } satisfies typeof MemoryFactOutput.Type;
};

export const toMemoryRelationOutput = (
  relation: MemoryRelation,
  sensitiveValues: ReadonlyArray<string>,
) =>
  ({
    subject: promptMemoryText(redactSecrets(relation.subject, sensitiveValues)),
    relation: relation.relation,
    object: promptMemoryText(redactSecrets(relation.object, sensitiveValues)),
    memoryId: relation.memoryId,
    scope: scopeArgumentOf(relation.scope),
  }) satisfies typeof MemoryRelationOutput.Type;

export const memoryPolicyFailure = (guidance: string) =>
  new ToolExecutionFailedError({ guidance, message: guidance });

export const requireMemoryWritable = (context: AgentMemoryToolContextValue) =>
  Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.connectedCircleWrite)).pipe(
    Effect.when(() => context.connectedCircle),
  );

export const requireNoSentinel = (text: string) =>
  Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.sentinel)).pipe(
    Effect.when(() => containsSystemMetadataSentinel(text)),
  );

export const requireNoSensitiveValues = (text: string, sensitiveValues: ReadonlyArray<string>) =>
  Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.secretValue)).pipe(
    Effect.when(() => redactSecrets(text, sensitiveValues) !== text || containsSecretShape(text)),
  );

export interface ResolveScopeOptions {
  readonly scope: typeof MemoryScopeName.Type;
  readonly circleId?: string;
  readonly repositoryId?: string;
  readonly context: AgentMemoryToolContextValue;
  readonly verify: "cached" | "authoritative";
  readonly purpose: "read" | "write";
}

const verifiedRepositoryScope = Effect.fn("ai.memoryLib.verifiedRepositoryScope")(function* ({
  repositoryId,
  verify,
}: {
  readonly repositoryId: string;
  readonly verify: "cached" | "authoritative";
}) {
  const user = yield* CurrentUser;

  const fullName = yield* Effect.if(verify === "cached", {
    onTrue: () =>
      Effect.flatMap(MemoryRepositoryAccess, (access) =>
        access.accessibleRepositoryIds({ orgId: user.orgId, repositoryIds: [repositoryId] }),
      ).pipe(
        Effect.flatMap(({ degraded, verified }) =>
          degraded || !verified.has(repositoryId)
            ? Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.repositoryUnavailable))
            : Effect.succeed<string | null>(null),
        ),
      ),
    onFalse: () =>
      Effect.flatMap(GithubCoding, (github) =>
        github.accessRepository({ orgId: user.orgId, repositoryId }),
      ).pipe(
        Effect.map(({ repository }): string | null => repository.fullName),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not verify a repository for agent memory", {
            cause,
            repositoryId,
          }).pipe(
            Effect.zipRight(
              Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.repositoryUnavailable)),
            ),
          ),
        ),
      ),
  });
  return {
    kind: "repository",
    organizationId: user.orgId,
    repositoryId,
    repositoryFullName: fullName,
  } satisfies MemoryScope;
});

export const grantResolvedScope = (context: AgentMemoryToolContextValue, scope: MemoryScope) =>
  Ref.update(context.allowedScopes, (granted) =>
    (context.connectedCircle && scope.kind !== "circle") ||
    (!context.privateConversation && scope.kind === "member") ||
    Array.some(granted, (candidate) => scopeKey(candidate) === scopeKey(scope))
      ? granted
      : [...granted, scope],
  );

interface GrantedScopeOptions {
  readonly allowed: ReadonlyArray<MemoryScope>;
  readonly matches: (candidate: MemoryScope) => boolean;
  readonly guidance: string;
}

const grantedScope = ({ allowed, matches, guidance }: GrantedScopeOptions) =>
  Option.match(Array.findFirst(allowed, matches), {
    onNone: () => Effect.fail(memoryPolicyFailure(guidance)),
    onSome: (scope) => Effect.succeed(scope),
  });

type PersonalScopeOptions = Pick<ResolveScopeOptions, "context" | "purpose">;

const personalScope = Effect.fn("ai.memoryLib.personalScope")(function* ({
  context,
  purpose,
}: PersonalScopeOptions) {
  const user = yield* CurrentUser;

  const asker = (yield* Ref.get(context.attributionMemberId)) ?? user.memberId;
  const own = {
    kind: "member",
    organizationId: user.orgId,
    memberId: user.memberId,
  } satisfies MemoryScope;

  if (context.privateConversation) return own;
  if (purpose === "read") {
    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.personalInShared);
  }
  if (asker !== user.memberId) {
    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.personalForAnotherPerson);
  }

  return own;
});

export const resolveScope = Effect.fn("ai.memoryLib.resolveScope")(function* ({
  scope,
  circleId,
  repositoryId,
  context,
  verify,
  purpose,
}: ResolveScopeOptions) {
  const audience = yield* ToolAudience;

  const allowed = yield* Ref.get(context.allowedScopes);
  const refusal = circleScopeRefusal({ audience, circleId, scope });

  if (context.connectedCircle && (scope !== "circle" || Option.isSome(refusal))) {
    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.connectedCircleOnly);
  }

  if (Option.isSome(refusal)) {
    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE[refusal.value]);
  }

  if (scope === "personal") return yield* personalScope({ context, purpose });

  if (scope === "pair") {
    return yield* grantedScope({
      allowed,
      matches: (candidate) => candidate.kind === "pair",
      guidance: MEMORY_POLICY_GUIDANCE.pairOutsideDirect,
    });
  }

  if (scope === "workspace") {
    return yield* grantedScope({
      allowed,
      matches: (candidate) => candidate.kind === "workspace",
      guidance: MEMORY_POLICY_GUIDANCE.workspaceDenied,
    });
  }

  if (scope === "circle") {
    if (circleId === undefined) {
      return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.circleWithoutId);
    }

    return yield* grantedScope({
      allowed,
      matches: (candidate) => candidate.kind === "circle" && candidate.teamId === circleId,
      guidance: MEMORY_POLICY_GUIDANCE.circleOutsideConversation,
    });
  }

  if (repositoryId === undefined) {
    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.repositoryUnavailable);
  }

  const opened = Array.findFirst(
    allowed,
    (candidate) => candidate.kind === "repository" && candidate.repositoryId === repositoryId,
  );

  if (Option.isSome(opened)) return opened.value;

  return yield* verifiedRepositoryScope({ repositoryId, verify });
});

export interface ConfidentialityRuleOptions {
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
}

export const requireConfidentialityRule = ({ kind, scope }: ConfidentialityRuleOptions) =>
  Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.personalOutsideMember)).pipe(
    Effect.when(() => scope.kind !== "member" && (kind === "personal" || kind === "profile")),
  );

export interface ResolveAboutMemberOptions {
  readonly aboutMemberId?: string;
  readonly context: AgentMemoryToolContextValue;
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
}

const isActiveWorkspaceMember = Effect.fn("ai.memoryLib.isActiveWorkspaceMember")(function* ({
  memberId,
  organizationId,
}: {
  readonly memberId: string;
  readonly organizationId: string;
}) {
  const db = yield* PrismaService;

  const member = yield* withSafeToolFailure(
    db.member.findFirst({
      where: { id: memberId, organizationId, deactivated: false },
      select: { id: true },
    }),
  ).pipe(Effect.map(Option.fromNullable));

  return Option.isSome(member);
});

const matchWorkspaceMemberByName = Effect.fn("ai.memoryLib.matchWorkspaceMemberByName")(function* ({
  name,
  organizationId,
}: {
  readonly name: string;
  readonly organizationId: string;
}) {
  const members = yield* withSafeToolFailure(loadActiveMemberNames({ organizationId }));

  return Option.fromNullable(resolveUniqueMemberName(name, members));
});

interface SubjectRuleOptions {
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
}

const ownPersonalSubject = ({ kind, scope }: SubjectRuleOptions) =>
  kind === "personal" && scope.kind === "member";

const participantSubject = (context: AgentMemoryToolContextValue, memberId: string) =>
  !context.privateConversation && Array.contains(context.participantMemberIds, memberId);

export const resolveAboutMember = Effect.fn("ai.memoryLib.resolveAboutMember")(function* ({
  aboutMemberId,
  context,
  kind,
  scope,
}: ResolveAboutMemberOptions) {
  const user = yield* CurrentUser;

  if (scope.kind === "repository") return null;
  if (aboutMemberId === undefined) {
    return ownPersonalSubject({ kind, scope }) ? user.memberId : null;
  }
  if (aboutMemberId === user.memberId) return aboutMemberId;

  const known = yield* isActiveWorkspaceMember({
    memberId: aboutMemberId,
    organizationId: user.orgId,
  });

  if (!known) {
    const named = yield* matchWorkspaceMemberByName({
      name: aboutMemberId,
      organizationId: user.orgId,
    });

    if (Option.isNone(named)) return null;
    if (ownPersonalSubject({ kind, scope })) return named.value;
    if (participantSubject(context, named.value)) return named.value;

    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.nonParticipantSubject);
  }

  if (ownPersonalSubject({ kind, scope })) return aboutMemberId;
  if (participantSubject(context, aboutMemberId)) return aboutMemberId;

  return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.nonParticipantSubject);
});
