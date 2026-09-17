import type {
  MemoryKind,
  MemoryRelation,
  MemoryScope,
  RetrievedMemory,
} from "@reintersect/agent-memory";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import {
  containsSecretShape,
  MemoryKindSchema,
  MemoryRepositoryAccess,
  scopeKey,
} from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { containsSystemMetadataSentinel, redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, HashSet, Match, Option, Ref, Schema } from "effect";
import { promptMemoryText } from "#ai/prompts/index";
import { formatDisplayName, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { GithubCoding } from "#services/githubCoding";

export const MEMORY_POLICY_GUIDANCE = {
  personalInShared:
    "Personal memory isn't available in a shared conversation. Ask them to tell you again in a private one, or store this at the Circle or workspace level if it's about how the team works.",
  circleWithoutId: "Name the Circle with circleId. GetCircles lists the ones you can see.",
  circleOutsideConversation:
    "Not everyone in this conversation is in that Circle, so you can't write to its memory from here.",
  repositoryUnavailable:
    "That repository isn't available to this workspace, so you can't write to its memory from here.",
  workspaceDenied: "You can't write workspace memory from this conversation.",
  personalOutsideMember:
    "Circle, repository and workspace memory is for how the team works, not for facts about a person. Keep this one personal or leave it out.",
  sentinel:
    "That text contains a character Reintersect reserves for its own use. Write it again without it.",
  nonParticipantSubject:
    "That person isn't taking part in this conversation, so you can't record something about them here.",
  forgetWithoutId: "Give the id shown with the fact, or search for it first.",
  secretValue:
    "That text carries a secret value. Write the fact without it: name the variable or token and what it is for, never its value.",
} as const;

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
  scope: MemoryScopeArgument,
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
  scope: MemoryScopeArgument,
  hop: Schema.optional(Schema.Literal(1, 2)),
});

const scopeArgumentOf = Match.type<MemoryScope>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: () => "personal" as const,
    circle: () => "circle" as const,
    workspace: () => "workspace" as const,
    repository: () => "repository" as const,
  }),
);

export const toMemoryFactOutput = (
  fact: RetrievedMemory,
  sensitiveValues: ReadonlyArray<string>,
) => {
  const source = Array.head(fact.sources);

  return {
    memoryId: fact.id,
    text: promptMemoryText(redactSecrets(fact.text, sensitiveValues)),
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

const ABSENT_ARGUMENTS = HashSet.make("none", "null", "unknown", "n/a", "undefined");

export const presentArgument = (value: string | undefined) => {
  const trimmed = value?.trim() ?? "";

  return trimmed.length === 0 || HashSet.has(ABSENT_ARGUMENTS, trimmed.toLowerCase())
    ? undefined
    : trimmed;
};

export const requireNoSentinel = (text: string) =>
  Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.sentinel)).pipe(
    Effect.when(() => containsSystemMetadataSentinel(text)),
  );

export const requireNoSensitiveValues = (text: string, sensitiveValues: ReadonlyArray<string>) =>
  Effect.fail(memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.secretValue)).pipe(
    Effect.when(() => redactSecrets(text, sensitiveValues) !== text || containsSecretShape(text)),
  );

export interface ResolveScopeOptions {
  readonly scope: typeof MemoryScopeArgument.Type;
  readonly circleId?: string;
  readonly repositoryId?: string;
  readonly context: AgentMemoryToolContextValue;
  readonly verify: "cached" | "authoritative";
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
    Array.some(granted, (candidate) => scopeKey(candidate) === scopeKey(scope))
      ? granted
      : [...granted, scope],
  );

export const resolveScope = Effect.fn("ai.memoryLib.resolveScope")(function* ({
  scope,
  circleId,
  repositoryId,
  context,
  verify,
}: ResolveScopeOptions) {
  const user = yield* CurrentUser;

  const allowed = yield* Ref.get(context.allowedScopes);

  if (scope === "personal") {
    if (!context.privateConversation) {
      return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.personalInShared);
    }

    return {
      kind: "member",
      organizationId: user.orgId,
      memberId: user.memberId,
    } satisfies MemoryScope;
  }

  if (scope === "workspace") {
    const workspace = Array.findFirst(allowed, (candidate) => candidate.kind === "workspace");

    if (Option.isNone(workspace)) {
      return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.workspaceDenied);
    }

    return workspace.value;
  }

  if (scope === "circle") {
    if (circleId === undefined) {
      return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.circleWithoutId);
    }

    const circle = Array.findFirst(
      allowed,
      (candidate) => candidate.kind === "circle" && candidate.teamId === circleId,
    );

    if (Option.isNone(circle)) {
      return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.circleOutsideConversation);
    }

    return circle.value;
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

const MEMBER_NAME_LOOKUP_LIMIT = 200;

const firstToken = (name: string) => name.split(" ")[0] ?? "";

const matchWorkspaceMemberByName = Effect.fn("ai.memoryLib.matchWorkspaceMemberByName")(function* ({
  name,
  organizationId,
}: {
  readonly name: string;
  readonly organizationId: string;
}) {
  const db = yield* PrismaService;

  const wanted = name.toLowerCase();
  const members = yield* withSafeToolFailure(
    db.member.findMany({
      where: { organizationId, deactivated: false },
      select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      take: MEMBER_NAME_LOOKUP_LIMIT,
    }),
  );
  const named = Array.filterMap(members, (member) =>
    Option.map(Option.fromNullable(formatDisplayName(member.user)), (display) => ({
      memberId: member.id,
      display: display.toLowerCase(),
    })),
  );
  const exact = Array.filter(named, ({ display }) => display === wanted);
  const matches =
    exact.length > 0 ? exact : Array.filter(named, ({ display }) => firstToken(display) === wanted);

  if (matches.length !== 1) return Option.none<string>();

  return Option.map(Array.head(matches), ({ memberId }) => memberId);
});

interface SubjectRuleOptions {
  readonly context: AgentMemoryToolContextValue;
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
}

const ownPersonalSubject = ({ context, kind, scope }: SubjectRuleOptions) =>
  context.privateConversation && kind === "personal" && scope.kind === "member";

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
    return ownPersonalSubject({ context, kind, scope }) ? user.memberId : null;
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
    if (ownPersonalSubject({ context, kind, scope })) return named.value;
    if (participantSubject(context, named.value)) return named.value;

    return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.nonParticipantSubject);
  }

  if (ownPersonalSubject({ context, kind, scope })) return aboutMemberId;
  if (participantSubject(context, aboutMemberId)) return aboutMemberId;

  return yield* memoryPolicyFailure(MEMORY_POLICY_GUIDANCE.nonParticipantSubject);
});
