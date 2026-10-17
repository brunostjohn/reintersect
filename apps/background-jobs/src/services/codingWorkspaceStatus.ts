import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { WorkStatusResult } from "#ai/tools/coding/schemas";
import { PrismaService } from "@reintersect/database";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Effect, Option, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { readTodos } from "#ai/tools/todoState";
import {
  agentTaskSnapshot,
  agentTaskStateLabel,
  listAgentTasks,
} from "#exports/services/agentTasks";
import { listPreviews } from "./codingPreviewRegistry";
import { commandStatus } from "./codingWorkspaceCommands";
import { emptyRepositoryField, workingBranch } from "./codingWorkspaceEmptyRepository";
import { repositoryPublicationIsCurrent, shellQuote } from "./codingWorkspaceHelpers";
import { type CodingSandboxLease, CodingSandboxLeaseCache } from "./codingWorkspaceTypes";

interface GitCounts {
  readonly dirtyFiles: number;
  readonly commitsAhead: number;
  readonly headSha: string;
}

const UNBORN_COUNTS_COMMAND =
  "git status --porcelain | wc -l; git rev-list --count HEAD 2>/dev/null || echo 0; git rev-parse --verify --quiet HEAD; true";

const countsCommand = (baseSha: string | null) =>
  baseSha === null
    ? UNBORN_COUNTS_COMMAND
    : `git status --porcelain | wc -l; git rev-list --count ${shellQuote(baseSha)}..HEAD; git rev-parse HEAD`;

const gitCounts = Effect.fn("codingWorkspace.gitCounts")(function* (
  sandbox: VercelSandboxInstance,
  repo: MemberAgentConversationCodingRepository,
) {
  const result = yield* sandbox
    .executeCommand({ cwd: repo.localPath, command: countsCommand(repo.baseSha) })
    .pipe(Effect.option);

  return Option.flatMap(result, ({ exitCode, stdout }) => {
    const [dirty = "", ahead = "", head = ""] = stdout.trim().split("\n");
    const counts: GitCounts = {
      dirtyFiles: Number(dirty.trim()),
      commitsAhead: Number(ahead.trim()),
      headSha: head.trim(),
    };
    const headKnown = counts.headSha !== "" || repo.baseSha === null;

    return exitCode === 0 && Number.isInteger(counts.dirtyFiles) && headKnown
      ? Option.some(counts)
      : Option.none();
  });
});

const repositoryStatus = (
  repo: MemberAgentConversationCodingRepository,
  counts: Option.Option<GitCounts>,
) => ({
  repositoryId: repo.githubRepositoryId,
  fullName: `${repo.owner}/${repo.name}`,
  branch: workingBranch(repo),
  workDir: redactSecrets(repo.localPath),
  dirtyFiles: Option.getOrUndefined(Option.map(counts, ({ dirtyFiles }) => dirtyFiles)),
  commitsAhead: Option.getOrUndefined(Option.map(counts, ({ commitsAhead }) => commitsAhead)),
  pullRequest:
    repo.pullRequestNumber === null || repo.pullRequestUrl === null
      ? undefined
      : {
          number: repo.pullRequestNumber,
          url: repo.pullRequestUrl,
          state: repo.pullRequestState ?? "unknown",
        },
  published: Option.getOrUndefined(
    Option.map(counts, ({ dirtyFiles, headSha }) =>
      repositoryPublicationIsCurrent({
        status: dirtyFiles > 0 ? "dirty" : "",
        sourceHeadSha: headSha === "" ? null : headSha,
        baseSha: repo.baseSha,
        publishedSourceHeadSha: repo.publishedSourceHeadSha,
        pullRequestNumber: repo.pullRequestNumber,
        pullRequestState: repo.pullRequestState,
      }),
    ),
  ),
  ...emptyRepositoryField(repo),
});

export const workStatus = Effect.fn("codingWorkspace.workStatus")(function* () {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;
  const leaseCache = yield* Effect.serviceOption(CodingSandboxLeaseCache);

  const lease = yield* Option.match(leaseCache, {
    onNone: () => Effect.succeed(Option.none<CodingSandboxLease>()),
    onSome: (leases) =>
      Ref.get(leases).pipe(
        Effect.map((current) => Option.fromNullable(current.get(conversationId))),
      ),
  });
  const repositories = yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandbox: { conversationId } },
    orderBy: { createdAt: "asc" },
  });
  const commands = yield* db.memberAgentConversationCodingCommand.findMany({
    where: { sandbox: { conversationId }, state: { in: ["Queued", "Running"] } },
    orderBy: { createdAt: "asc" },
    select: { id: true, command: true, state: true, mode: true, task: { select: { id: true } } },
  });
  const runningTasks = yield* listAgentTasks({ conversationId, states: ["Running"] });
  const setupTasks = yield* db.memberAgentConversationTask.findMany({
    where: { conversationId, kind: "RepositorySetup", repositoryId: { not: null } },
    orderBy: { startedAt: "desc" },
    select: { id: true, state: true, repositoryId: true },
  });
  const todos = yield* readTodos(conversationId);
  const repositoryStatuses = yield* Effect.forEach(
    repositories,
    (repo) =>
      Option.match(lease, {
        onNone: () => Effect.succeed(Option.none<GitCounts>()),
        onSome: ({ wrapper }) => gitCounts(wrapper, repo),
      }).pipe(
        Effect.map((counts) => ({
          ...repositoryStatus(repo, counts),
          setup: Option.getOrUndefined(
            Option.map(
              Array.findFirst(setupTasks, (task) => task.repositoryId === repo.id),
              (task) => ({ taskId: task.id, state: agentTaskStateLabel(task.state) }),
            ),
          ),
        })),
      ),
    { concurrency: 2 },
  );

  return {
    repositories: repositoryStatuses,
    previews: yield* listPreviews(),
    commands: commands.map(({ id, command, state, mode, task }) => ({
      commandId: id,
      taskId: task?.id,
      command,
      status: commandStatus(state),
      mode: mode === "Background" ? ("background" as const) : ("foreground" as const),
    })),
    tasks: runningTasks.map(agentTaskSnapshot),
    todos,
  } satisfies WorkStatusResult;
});
