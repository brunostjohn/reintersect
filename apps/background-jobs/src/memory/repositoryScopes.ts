import type { MemoryRepositoryOrigin } from "@reintersect/agent-memory";
import type { RepositorySummary } from "#ai/tools/coding/schemas";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, pipe } from "effect";
import { GithubCoding } from "#services/githubCoding";

const MEMORY_SANDBOX_REPOSITORY_LIMIT = 8;
const MEMORY_NAMED_REPOSITORY_LIMIT = 5;
const MEMORY_REPOSITORY_LIMIT = 10;

const REPOSITORY_TOKEN = /\b[A-Za-z0-9][\w.-]*\/[A-Za-z0-9][\w.-]*\b/gu;

export interface MemoryRepositoryCandidate {
  readonly repositoryId: string;
  readonly label: string;
  readonly defaultBranch: string | null;
  readonly origin: MemoryRepositoryOrigin;
}

export interface MemoryRepositoryCandidatesOptions {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly text: string;
}

const namedTokens = (text: string) =>
  pipe(
    Array.fromIterable(text.matchAll(REPOSITORY_TOKEN)),
    Array.map(([token]) => token.toLowerCase()),
    Array.dedupe,
    HashSet.fromIterable,
  );

export const memoryRepositoryCandidates = Effect.fn("memory.repositoryCandidates")(function* ({
  conversationId,
  organizationId,
  text,
}: MemoryRepositoryCandidatesOptions) {
  const db = yield* PrismaService;
  const github = yield* GithubCoding;

  const sandboxRows = yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandbox: { conversationId } },
    orderBy: { updatedAt: "desc" },
    take: MEMORY_SANDBOX_REPOSITORY_LIMIT,
    select: { githubRepositoryId: true, owner: true, name: true, defaultBranch: true },
  });
  const sandbox = sandboxRows.map(
    ({ defaultBranch, githubRepositoryId, name, owner }): MemoryRepositoryCandidate => ({
      repositoryId: githubRepositoryId,
      label: `${owner}/${name}`,
      defaultBranch,
      origin: "sandbox",
    }),
  );
  const tokens = namedTokens(text);

  if (HashSet.size(tokens) === 0) return Array.take(sandbox, MEMORY_REPOSITORY_LIMIT);

  const installed = yield* github.listRepositoriesCached(organizationId).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not resolve named repositories for memory extraction", {
        cause,
        organizationId,
      }).pipe(Effect.as(Array.empty<RepositorySummary>())),
    ),
  );
  const sandboxIds = HashSet.fromIterable(sandbox.map(({ repositoryId }) => repositoryId));
  const named = pipe(
    installed,
    Array.filter(
      ({ fullName, repositoryId }) =>
        HashSet.has(tokens, fullName.toLowerCase()) && !HashSet.has(sandboxIds, repositoryId),
    ),
    Array.take(MEMORY_NAMED_REPOSITORY_LIMIT),
    Array.map(
      ({ defaultBranch, fullName, repositoryId }): MemoryRepositoryCandidate => ({
        repositoryId,
        label: fullName,
        defaultBranch,
        origin: "named",
      }),
    ),
  );

  return Array.take([...sandbox, ...named], MEMORY_REPOSITORY_LIMIT);
});
