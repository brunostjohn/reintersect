import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { repositoryPublicationIsCurrent } from "./codingWorkspaceHelpers";

type PublishableRepository = Pick<
  MemberAgentConversationCodingRepository,
  "localPath" | "baseSha" | "publishedSourceHeadSha" | "pullRequestNumber" | "pullRequestState"
>;

interface PublicationStateOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repo: PublishableRepository;
}

export const publicationState = Effect.fn("codingWorkspace.publicationState")(function* ({
  sandbox,
  repo,
}: PublicationStateOptions) {
  const status = yield* sandbox.executeCommand({
    cwd: repo.localPath,
    command: "git status --porcelain",
  });
  const head = yield* sandbox.executeCommand({
    cwd: repo.localPath,
    command: "git rev-parse HEAD",
  });
  const unbornWithoutCommits = head.exitCode !== 0 && repo.baseSha === null;
  if (status.exitCode !== 0 || (head.exitCode !== 0 && !unbornWithoutCommits)) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't read the repository's Git status.",
    });
  }

  const changes = status.stdout.trim();

  return {
    dirty: changes !== "",
    current: repositoryPublicationIsCurrent({
      status: changes,
      sourceHeadSha: unbornWithoutCommits ? null : head.stdout.trim(),
      baseSha: repo.baseSha,
      publishedSourceHeadSha: repo.publishedSourceHeadSha,
      pullRequestNumber: repo.pullRequestNumber,
      pullRequestState: repo.pullRequestState,
    }),
  };
});

export const runningForegroundCommands = Effect.fn("codingWorkspace.runningForegroundCommands")(
  function* (repositoryIds: ReadonlyArray<string>) {
    if (Array.isEmptyReadonlyArray(repositoryIds)) return 0;

    const db = yield* PrismaService;
    const { conversationId } = yield* CodingConversationContext;

    return yield* db.memberAgentConversationCodingCommand.count({
      where: {
        sandbox: { conversationId },
        repository: { githubRepositoryId: { in: [...repositoryIds] } },
        mode: "Foreground",
        state: { in: ["Queued", "Running"] },
      },
    });
  },
);

export const conversationRepositories = Effect.gen(function* () {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  return yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandbox: { conversationId } },
    orderBy: { createdAt: "asc" },
  });
});
