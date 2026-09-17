import type { MemoryScope, ScopeProfile } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { CurrentUser } from "@reintersect/effect/services";
import type { MemoryProfileEntry } from "#ai/prompts/index";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { type Context, Effect, Array as EffectArray, HashMap, Option, Order, pipe } from "effect";
import { MEMORY_CIRCLE_PROFILE_LIMIT, MEMORY_REPOSITORY_PROFILE_LIMIT } from "#ai/prompts/index";

type TurnUser = Context.Tag.Service<typeof CurrentUser>;

export interface MemoryContextRepository {
  readonly repositoryId: string;
  readonly label: string;
}

export interface MemoryContextProfiles {
  readonly member?: MemoryProfileEntry;
  readonly circles: ReadonlyArray<MemoryProfileEntry>;
  readonly workspace?: MemoryProfileEntry;
  readonly repositories: ReadonlyArray<MemoryProfileEntry>;
}

export interface MemoryContext {
  readonly allowedScopes: ReadonlyArray<MemoryScope>;
  readonly profiles: MemoryContextProfiles;
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly repositories: ReadonlyArray<MemoryContextRepository>;
  readonly circleLabels: ReadonlyMap<string, string>;
}

export const EMPTY_MEMORY_CONTEXT: MemoryContext = {
  allowedScopes: [],
  profiles: { circles: [], repositories: [] },
  participantMemberIds: [],
  repositories: [],
  circleLabels: new Map(),
};

const MEMORY_CONTEXT_TIMEOUT = "3 seconds";

const CONVERSATION_MEMORY_SELECT = {
  memberId: true,
  participants: { select: { memberId: true } },
  sharedWithMembers: { select: { memberId: true } },
  codingSandbox: {
    select: {
      repositories: {
        select: { githubRepositoryId: true, owner: true, name: true },
      },
    },
  },
} satisfies Prisma.MemberAgentConversationSelect;

type SandboxRepositoryRow = {
  readonly githubRepositoryId: string;
  readonly owner: string;
  readonly name: string;
};

const profileEntry = ({ displayName, summary }: ScopeProfile): MemoryProfileEntry => ({
  name: displayName,
  summary,
});

const byUpdatedAtDesc = Order.reverse(
  Order.mapInput(Order.Date, (profile: ScopeProfile) => profile.updatedAt),
);

const repositoryEntries = (
  profiles: ReadonlyArray<ScopeProfile>,
  repositoryIds: ReadonlyArray<string>,
) =>
  pipe(
    repositoryIds,
    EffectArray.filterMap((repositoryId) =>
      EffectArray.findFirst(
        profiles,
        (profile) =>
          profile.scope.kind === "repository" && profile.scope.repositoryId === repositoryId,
      ),
    ),
    EffectArray.take(MEMORY_REPOSITORY_PROFILE_LIMIT),
    EffectArray.map(profileEntry),
  );

const buildProfiles = (
  profiles: ReadonlyArray<ScopeProfile>,
  repositoryIds: ReadonlyArray<string>,
): MemoryContextProfiles => ({
  member: pipe(
    EffectArray.findFirst(profiles, ({ scope }) => scope.kind === "member"),
    Option.map(profileEntry),
    Option.getOrUndefined,
  ),
  circles: pipe(
    profiles,
    EffectArray.filter(({ scope }) => scope.kind === "circle"),
    EffectArray.sort(byUpdatedAtDesc),
    EffectArray.take(MEMORY_CIRCLE_PROFILE_LIMIT),
    EffectArray.map(profileEntry),
  ),
  workspace: pipe(
    EffectArray.findFirst(profiles, ({ scope }) => scope.kind === "workspace"),
    Option.map(profileEntry),
    Option.getOrUndefined,
  ),
  repositories: repositoryEntries(profiles, repositoryIds),
});

export interface LoadMemoryContextOptions {
  readonly conversationId: string;
  readonly privateConversation: boolean;
  readonly codingEnabled: boolean;
  readonly continuationRepositoryId?: string;
  readonly user: TurnUser;
}

const loadContext = Effect.fn("memoryContext.load")(function* ({
  conversationId,
  privateConversation,
  codingEnabled,
  continuationRepositoryId,
  user,
}: LoadMemoryContextOptions) {
  const agentMemory = yield* AgentMemory;
  const db = yield* PrismaService;

  const subject = { memberId: user.memberId, orgId: user.orgId, userId: user.userId };
  const extraRepositoryIds =
    codingEnabled && continuationRepositoryId !== undefined ? [continuationRepositoryId] : [];

  const [granted, conversation] = yield* Effect.all(
    [
      agentMemory.access.allowedScopesForConversation({
        conversationId,
        extraRepositoryIds,
        subject,
      }),
      db.memberAgentConversation.findUnique({
        where: { id: conversationId },
        select: CONVERSATION_MEMORY_SELECT,
      }),
    ],
    { concurrency: "unbounded" },
  );

  const allowedScopes = pipe(
    granted,
    EffectArray.filter((scope) => (scope.kind === "member" ? privateConversation : true)),
    EffectArray.filter((scope) => (scope.kind === "repository" ? codingEnabled : true)),
  );
  const repositoryIds = pipe(
    allowedScopes,
    EffectArray.filterMap((scope) =>
      scope.kind === "repository" ? Option.some(scope.repositoryId) : Option.none(),
    ),
  );
  const circleIds = pipe(
    allowedScopes,
    EffectArray.filterMap((scope) =>
      scope.kind === "circle" ? Option.some(scope.teamId) : Option.none(),
    ),
  );
  const sandboxRows: ReadonlyArray<SandboxRepositoryRow> =
    conversation?.codingSandbox?.repositories ?? [];
  const sandboxById = HashMap.fromIterable(
    sandboxRows.map((row) => [row.githubRepositoryId, row] as const),
  );

  const [profiles, circles] = yield* Effect.all(
    [
      agentMemory.profile.get({ scopes: allowedScopes }),
      db.team.findMany({
        where: { id: { in: [...circleIds] } },
        select: { id: true, name: true },
      }),
    ],
    { concurrency: "unbounded" },
  );

  return {
    allowedScopes,
    profiles: buildProfiles(profiles, repositoryIds),
    participantMemberIds: pipe(
      [
        ...(conversation === null ? [] : [conversation.memberId]),
        ...(conversation?.participants ?? []).map(({ memberId }) => memberId),
        ...(conversation?.sharedWithMembers ?? []).map(({ memberId }) => memberId),
      ],
      EffectArray.dedupe,
    ),
    repositories: pipe(
      repositoryIds,
      EffectArray.filterMap((repositoryId) =>
        pipe(
          HashMap.get(sandboxById, repositoryId),
          Option.map(
            (row): MemoryContextRepository => ({
              repositoryId,
              label: `${row.owner}/${row.name}`,
            }),
          ),
        ),
      ),
    ),
    circleLabels: new Map(circles.map(({ id, name }) => [id, name] as const)),
  } satisfies MemoryContext;
});

export const loadMemoryContext = (options: LoadMemoryContextOptions) =>
  loadContext(options).pipe(
    Effect.timeout(MEMORY_CONTEXT_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not load agent memory for this turn", {
        cause,
        conversationId: options.conversationId,
      }).pipe(Effect.as(EMPTY_MEMORY_CONTEXT)),
    ),
  );
