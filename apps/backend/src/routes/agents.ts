import type {
  MemoryProvenanceLink,
  MemoryScopeRepository,
  MemorySubject,
} from "@reintersect/agent-memory";
import {
  AgentMemory,
  memorySourcePermalink,
  REPOSITORY_MEMORY_KINDS,
  scopeKey,
} from "@reintersect/agent-memory";
import { GithubCoding } from "@reintersect/background-jobs";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentConversationAccessibleBy,
  agentMemoryAccessibleBy,
  PrismaService,
  teamAccessibleBy,
} from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import {
  PosthogService,
  RecentActivity,
  type RecentActivityKind,
  readCodingRepositories,
} from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashSet, Layer, Option, pipe } from "effect";
import { CurrentPaid } from "#client";
import { UnauthorizedError } from "#errors/index";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { AgentsRPC } from "#rpc";
import { workspaceCodingMemory } from "#workspaceCodingMemory";

export const RECENT_ACTIVITY_RESPONSE_LIMIT = 50;

const SUGGESTION_ACTIVITY_KINDS = HashSet.make<ReadonlyArray<RecentActivityKind>>(
  "postCreated",
  "postEdited",
  "postViewed",
  "replyCreated",
);

const REPOSITORY_MEMORY_FACT_LIMIT = 3;

const CODING_AGENT_FLAG = "vercel-sandbox-coding-agent";

const codingDisabled = { enabled: false, connected: false, repositories: [] } as const;
const githubDisconnected = { enabled: true, connected: false, repositories: [] } as const;
const memoryCardDisabled = {
  enabled: false,
  narrative: null,
  facts: [],
  lastChange: null,
} as const;

const workspaceCodingMemoryDisabled = {
  enabled: false,
  repositories: [],
  totals: { contributorCount: 0, repositoryCount: 0, sessionCount: 0 },
} as const;

const PROVENANCE_LINK_SELECT = {
  sourceKind: true,
  externalRef: true,
  externalUrl: true,
  codingSession: { select: { host: true, repositoryFullName: true } },
  connectorResource: { select: { state: true, syncedAt: true, title: true, url: true } },
  conversation: { select: { id: true, title: true } },
  post: { select: { id: true, team: { select: { slug: true } } } },
  reply: { select: { id: true, repliesToId: true } },
  callTranscriptVersion: true,
  callSegmentSeq: true,
  callSegmentStartMs: true,
  call: {
    select: {
      id: true,
      title: true,
      post: { select: { id: true, aiGeneratedTitle: true, team: { select: { slug: true } } } },
    },
  },
} as const;

const readableProvenance = (subject: MemorySubject) => ({
  take: 1,
  orderBy: { createdAt: "desc" as const },
  where: {
    OR: [
      { conversationId: null, postId: null, callId: null },
      { conversation: agentConversationAccessibleBy(subject) },
      { post: { team: teamAccessibleBy(subject) } },
      { call: { team: teamAccessibleBy(subject) } },
    ],
  },
  select: PROVENANCE_LINK_SELECT,
});

const permalinkOf = (provenance: ReadonlyArray<MemoryProvenanceLink>) =>
  pipe(Array.head(provenance), Option.flatMap(memorySourcePermalink), Option.getOrNull);

interface RepositoryMemoryOptions {
  readonly scope: MemoryScopeRepository;
  readonly subject: MemorySubject;
}

const repositoryFacts = Effect.fn("agents.repositoryFacts")(function* ({
  scope,
  subject,
}: RepositoryMemoryOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId: subject.orgId,
      scopeKey: scopeKey(scope),
      kind: { in: [...REPOSITORY_MEMORY_KINDS] },
      AND: [agentMemoryAccessibleBy(subject)],
    },
    select: {
      id: true,
      text: true,
      kind: true,
      createdAt: true,
      provenance: readableProvenance(subject),
    },
    orderBy: [{ salience: "asc" }, { createdAt: "desc" }, { id: "desc" }],
    take: REPOSITORY_MEMORY_FACT_LIMIT,
  });

  return Array.map(rows, (row) => ({
    memoryId: row.id,
    text: row.text,
    kind: row.kind,
    recordedOn: row.createdAt.getTime(),
    permalink: permalinkOf(row.provenance),
  }));
});

const repositoryLastChange = Effect.fn("agents.repositoryLastChange")(function* ({
  scope,
  subject,
}: RepositoryMemoryOptions) {
  const db = yield* PrismaService;

  const row = yield* db.agentMemory.findFirst({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId: subject.orgId,
      scopeKey: scopeKey(scope),
      kind: "work_state",
      provenance: { some: { sourceKind: "connector" } },
      AND: [agentMemoryAccessibleBy(subject)],
    },
    select: {
      text: true,
      provenance: {
        take: 1,
        orderBy: { createdAt: "desc" },
        where: { sourceKind: "connector" },
        select: PROVENANCE_LINK_SELECT,
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  return pipe(
    Option.fromNullable(row),
    Option.map((found) => ({
      text: found.text,
      permalink: permalinkOf(found.provenance),
    })),
    Option.getOrNull,
  );
});

export const AgentsRPCLive = AgentsRPC.toLayer(
  Effect.gen(function* () {
    const activity = yield* RecentActivity;
    const agentMemory = yield* AgentMemory;
    const posthog = yield* PosthogService;
    const githubCoding = yield* GithubCoding;

    const codingEnabledFor = Effect.fn("agents.codingEnabledFor")(function* (options: {
      readonly userId: string;
      readonly orgId: string;
      readonly orgName: string;
    }) {
      return yield* Effect.if(dev, {
        onTrue: () => Effect.succeed(true),
        onFalse: () =>
          posthog
            .isFeatureEnabled(CODING_AGENT_FLAG, {
              distinctId: options.userId,
              groups: { organization: options.orgId },
              groupProperties: { organization: { name: options.orgName } },
            })
            .pipe(
              Effect.catchAllCause((cause) =>
                Effect.logWarning(
                  "Could not evaluate the Vercel Sandbox coding-agent rollout flag",
                  cause,
                ).pipe(Effect.as(false)),
              ),
            ),
      });
    });

    const listRepositories = Effect.fn("agents.listRepositories")(function* (orgId: string) {
      const repositories = yield* githubCoding.listRepositories(orgId).pipe(
        Effect.map(
          Array.map((repository) => ({
            repositoryId: repository.repositoryId,
            owner: repository.owner,
            name: repository.name,
            fullName: repository.fullName,
            defaultBranch: repository.defaultBranch,
            private: repository.private,
          })),
        ),
      );

      return { enabled: true, connected: true, repositories };
    });

    const repositoryAccessible = Effect.fn("agents.repositoryAccessible")(
      (options: { readonly orgId: string; readonly repositoryId: string }) =>
        githubCoding.listRepositoriesCached(options.orgId).pipe(
          Effect.map((repositories) =>
            Array.some(repositories, ({ repositoryId }) => repositoryId === options.repositoryId),
          ),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not verify the repository memory access", cause).pipe(
              Effect.as(true),
            ),
          ),
        ),
    );

    return {
      ListRecentActivity: Effect.fn("agents.listRecentActivity")(function* () {
        const { member } = yield* CurrentPaid;

        const now = yield* Clock.currentTimeMillis;
        const entries = yield* activity.list(member.id);

        return {
          now,
          entries: pipe(
            entries,
            Array.filter(({ kind }) => HashSet.has(SUGGESTION_ACTIVITY_KINDS, kind)),
            Array.take(RECENT_ACTIVITY_RESPONSE_LIMIT),
          ),
        };
      }),
      ListCodingRepositories: Effect.fn("agents.listCodingRepositories")(function* () {
        const { org, user } = yield* CurrentPaid;

        const enabled = yield* codingEnabledFor({
          userId: user.id,
          orgId: org.id,
          orgName: org.name,
        });

        if (!enabled) return codingDisabled;

        const cached = yield* readCodingRepositories(org.id).pipe(
          Effect.tapError((error) =>
            Effect.logWarning("Failed to read cached coding repositories", error),
          ),
          Effect.orElseSucceed(() => Option.none()),
        );

        if (Option.isSome(cached)) {
          return { enabled: true, connected: true, repositories: cached.value };
        }

        return yield* listRepositories(org.id).pipe(
          Effect.catchTag("CodingGithubUnavailableError", () => Effect.succeed(githubDisconnected)),
          Effect.tapError((error) => Effect.logError("Failed to list coding repositories", error)),
          Effect.mapError(
            () => new GenericError({ message: "GitHub could not list repositories" }),
          ),
        );
      }),
      RepositoryMemoryCard: Effect.fn("agents.repositoryMemoryCard")(function* ({ repositoryId }) {
        const { member, org, user } = yield* CurrentPaid;

        const extrasEnabled = yield* memoryExtrasEnabled({ org, user });

        if (!extrasEnabled) return memoryCardDisabled;

        const accessible = yield* repositoryAccessible({ orgId: org.id, repositoryId });

        if (!accessible) {
          return yield* new UnauthorizedError({
            message: "This repository is not part of the workspace GitHub installation",
          });
        }

        const scope = {
          kind: "repository",
          organizationId: org.id,
          repositoryId,
          repositoryFullName: null,
        } as const satisfies MemoryScopeRepository;
        const subject = { memberId: member.id, orgId: org.id, userId: user.id };

        const [profiles, facts, lastChange] = yield* Effect.all(
          [
            agentMemory.profile.get({ scopes: [scope] }),
            repositoryFacts({ scope, subject }),
            repositoryLastChange({ scope, subject }),
          ],
          { concurrency: 3 },
        ).pipe(
          Effect.catchTag("PrismaConnectionError", (error) =>
            Effect.logError("Failed to read the repository memory card", error).pipe(
              Effect.andThen(
                new GenericError({ message: "The repository memory could not be read" }),
              ),
            ),
          ),
        );
        const narrative = pipe(
          Array.head(profiles),
          Option.flatMapNullable(({ summary }) => summary),
          Option.filter((summary) => summary.trim().length > 0),
          Option.getOrNull,
        );

        return { enabled: true, narrative, facts, lastChange };
      }),
      WorkspaceCodingMemory: Effect.fn("agents.workspaceCodingMemory")(function* () {
        const { org, user } = yield* CurrentPaid;

        const extrasEnabled = yield* memoryExtrasEnabled({ org, user });

        if (!extrasEnabled) return workspaceCodingMemoryDisabled;

        return yield* workspaceCodingMemory(org.id).pipe(
          Effect.catchTag("PrismaConnectionError", (error) =>
            Effect.logError("Failed to read the workspace coding memory", error).pipe(
              Effect.andThen(
                new GenericError({ message: "The workspace coding memory could not be read" }),
              ),
            ),
          ),
        );
      }),
    };
  }),
).pipe(Layer.provide(AgentMemory.DefaultWithoutDependencies));
