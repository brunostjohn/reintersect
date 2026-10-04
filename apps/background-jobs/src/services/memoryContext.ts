import type { MemoryScope, ScopeProfile } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { CurrentUser } from "@reintersect/effect/services";
import type {
  MemoryAnswerStyleOptions,
  MemoryProfileEntry,
  MemoryTodayOptions,
} from "#ai/prompts/index";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { memberLocalDay } from "@reintersect/effect/utils";
import {
  Clock,
  type Context,
  Effect,
  Array as EffectArray,
  HashMap,
  HashSet,
  Option,
  Order,
  pipe,
} from "effect";
import { MEMORY_CIRCLE_PROFILE_LIMIT, MEMORY_REPOSITORY_PROFILE_LIMIT } from "#ai/prompts/index";
import { memoryExtrasEnabled } from "#memory/extrasFlag";
import { connectedCircleIds, connectedCircleScopes } from "#services/connectedCircles";

type TurnUser = Context.Tag.Service<typeof CurrentUser>;

export interface MemoryContextRepository {
  readonly repositoryId: string;
  readonly label: string;
}

export interface MemoryContextProfiles {
  readonly member?: MemoryProfileEntry;
  readonly circles: ReadonlyArray<MemoryProfileEntry>;
  readonly workspace?: MemoryProfileEntry;
  readonly knowHow?: MemoryProfileEntry;
  readonly repositories: ReadonlyArray<MemoryProfileEntry>;
}

export interface MemoryContext {
  readonly allowedScopes: ReadonlyArray<MemoryScope>;
  readonly profiles: MemoryContextProfiles;
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly repositories: ReadonlyArray<MemoryContextRepository>;
  readonly circleLabels: ReadonlyMap<string, string>;
  readonly today?: MemoryTodayOptions;
  readonly answerStyle?: MemoryAnswerStyleOptions;
  readonly connectedCircle: boolean;
}

export const EMPTY_MEMORY_CONTEXT: MemoryContext = {
  allowedScopes: [],
  connectedCircle: false,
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

interface BuildProfilesOptions {
  readonly extrasEnabled: boolean;
  readonly profiles: ReadonlyArray<ScopeProfile>;
  readonly repositoryIds: ReadonlyArray<string>;
}

const knowHowEntry = (profiles: ReadonlyArray<ScopeProfile>) =>
  pipe(
    EffectArray.findFirst(profiles, ({ scope }) => scope.kind === "workspace"),
    Option.filter(({ knowHow }) => knowHow.trim().length > 0),
    Option.map(
      ({ displayName, knowHow }): MemoryProfileEntry => ({
        name: displayName,
        summary: knowHow,
      }),
    ),
    Option.getOrUndefined,
  );

const buildProfiles = ({
  extrasEnabled,
  profiles,
  repositoryIds,
}: BuildProfilesOptions): MemoryContextProfiles => ({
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
  knowHow: extrasEnabled ? knowHowEntry(profiles) : undefined,
  repositories: repositoryEntries(profiles, repositoryIds),
});

interface TurnScopesOptions {
  readonly codingEnabled: boolean;
  readonly connected: HashSet.HashSet<string>;
  readonly granted: ReadonlyArray<MemoryScope>;
  readonly privateConversation: boolean;
}

const turnScopes = ({
  codingEnabled,
  connected,
  granted,
  privateConversation,
}: TurnScopesOptions) =>
  HashSet.size(connected) > 0
    ? connectedCircleScopes(granted, connected)
    : pipe(
        granted,
        EffectArray.filter((scope) => (scope.kind === "member" ? privateConversation : true)),
        EffectArray.filter((scope) => (scope.kind === "repository" ? codingEnabled : true)),
      );

export interface LoadMemoryContextOptions {
  readonly conversationId: string;
  readonly privateConversation: boolean;
  readonly codingEnabled: boolean;
  readonly continuationRepositoryIds: ReadonlyArray<string>;
  readonly user: TurnUser;
}

const conversationConnectedCircles = Effect.fn("memoryContext.connectedCircles")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.findUnique({
    where: { id: conversationId },
    select: {
      initiatedFromPost: { select: { teamId: true } },
      sharedWithCircles: { select: { teamId: true } },
    },
  });

  return yield* connectedCircleIds([
    ...Option.toArray(Option.fromNullable(conversation?.initiatedFromPost?.teamId)),
    ...(conversation?.sharedWithCircles ?? []).map(({ teamId }) => teamId),
  ]);
});

interface LoadContextOptions extends LoadMemoryContextOptions {
  readonly connected: HashSet.HashSet<string>;
}

const loadContext = Effect.fn("memoryContext.load")(function* ({
  conversationId,
  privateConversation,
  codingEnabled,
  connected,
  continuationRepositoryIds,
  user,
}: LoadContextOptions) {
  const agentMemory = yield* AgentMemory;
  const db = yield* PrismaService;

  const subject = { memberId: user.memberId, orgId: user.orgId, userId: user.userId };
  const extraRepositoryIds = codingEnabled ? continuationRepositoryIds : [];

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

  const connectedCircle = HashSet.size(connected) > 0;
  const allowedScopes = turnScopes({ codingEnabled, connected, granted, privateConversation });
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

  const [profiles, circles, extrasFlagOn, member] = yield* Effect.all(
    [
      agentMemory.profile.get({ scopes: allowedScopes }),
      db.team.findMany({
        where: { id: { in: [...circleIds] } },
        select: { id: true, name: true },
      }),
      memoryExtrasEnabled({ organizationId: user.orgId, userId: user.userId }),
      db.member.findUnique({
        where: { id: user.memberId },
        select: { timeZone: true, user: { select: { firstName: true } } },
      }),
    ],
    { concurrency: "unbounded" },
  );

  const extrasEnabled = extrasFlagOn && !connectedCircle;
  const now = new Date(yield* Clock.currentTimeMillis);
  const timeZone = member?.timeZone ?? undefined;
  const upcoming = extrasEnabled
    ? yield* agentMemory.timeline.upcoming({ now, scopes: allowedScopes, subject, timeZone })
    : undefined;
  const today =
    upcoming === undefined ? undefined : { date: memberLocalDay({ now, timeZone }), ...upcoming };
  const styleRules =
    extrasEnabled && privateConversation ? yield* agentMemory.answerStyle.list({ subject }) : [];
  const answerStyle = EffectArray.isNonEmptyReadonlyArray(styleRules)
    ? {
        firstName: member?.user.firstName ?? "",
        rules: EffectArray.map(styleRules, ({ text }) => text),
      }
    : undefined;

  yield* Effect.annotateCurrentSpan({
    "memory.extras.today_lines": today === undefined ? 0 : today.due.length + today.expiring.length,
    "memory.extras.answer_style_lines": styleRules.length,
  });

  return {
    allowedScopes,
    profiles: buildProfiles({ extrasEnabled, profiles, repositoryIds }),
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
    today,
    answerStyle,
    connectedCircle,
  } satisfies MemoryContext;
});

export const loadMemoryContext = Effect.fn("memoryContext.loadWithinBudget")(function* (
  options: LoadMemoryContextOptions,
) {
  const connected = yield* conversationConnectedCircles(options.conversationId).pipe(
    Effect.timeout(MEMORY_CONTEXT_TIMEOUT),
    Effect.map(Option.some),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not check whether this turn is in a connected circle", {
        cause,
        conversationId: options.conversationId,
      }).pipe(Effect.as(Option.none<HashSet.HashSet<string>>())),
    ),
  );

  return yield* Option.match(connected, {
    onNone: () => Effect.succeed({ ...EMPTY_MEMORY_CONTEXT, connectedCircle: true }),
    onSome: (circles) =>
      loadContext({ ...options, connected: circles }).pipe(
        Effect.timeout(MEMORY_CONTEXT_TIMEOUT),
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not load agent memory for this turn", {
            cause,
            conversationId: options.conversationId,
          }).pipe(
            Effect.as({ ...EMPTY_MEMORY_CONTEXT, connectedCircle: HashSet.size(circles) > 0 }),
          ),
        ),
      ),
  });
});
