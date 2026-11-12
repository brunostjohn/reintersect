import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { checkoutRepository } from "./codingWorkspaceEmptyRepository";
import { repositoryGitUrl, runIsolatedGit } from "./codingWorkspaceGitIsolation";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";
import { withReadCredential } from "./codingWorkspaceReadCredential";
import { SANDBOX_WORKSPACE_DIR } from "./codingWorkspaceTypes";

export const REPOSITORIES_PATH = `${SANDBOX_WORKSPACE_DIR}/repositories`;
const GIT_IDENTITY_COMMAND = `printf '%s\\n%s\\n' "$(git config --global --get user.name)" "$(git config --global --get user.email)"`;

export type RepositoryAccess = Effect.Effect.Success<ReturnType<GithubCoding["accessRepository"]>>;

export const repositoryCredential = (access: RepositoryAccess) => ({
  installationId: access.installationId,
  repositoryId: access.repository.repositoryId,
});

export const configureGitIdentity = Effect.fn("codingWorkspace.configureGitIdentity")(function* (
  wrapper: VercelSandboxInstance,
  orgId: string,
) {
  const github = yield* GithubCoding;

  const current = yield* wrapper.executeCommand({ command: GIT_IDENTITY_COMMAND });
  const [name = "", email = ""] = current.stdout.split("\n");
  if (name !== "" && email !== "") return;

  const identity = yield* github.agentIdentity(orgId);

  yield* wrapper.executeCommand({
    command: `git config --global user.name ${shellQuote(identity.name)} && git config --global user.email ${shellQuote(identity.email)}`,
  });
});

interface CloneRepositoryOptions {
  readonly access: RepositoryAccess;
  readonly localPath: string;
  readonly wrapper: VercelSandboxInstance;
}

export const cloneRepository = Effect.fn("codingWorkspace.cloneRepository")(function* ({
  access,
  localPath,
  wrapper,
}: CloneRepositoryOptions) {
  yield* wrapper.deleteFile({ path: localPath, recursive: true }).pipe(
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.void),
    environmentFailure("clear an incomplete repository clone"),
  );

  return yield* checkoutRepository({
    sandbox: wrapper,
    credential: repositoryCredential(access),
    fullName: access.repository.fullName,
    defaultBranch: access.repository.defaultBranch,
    path: localPath,
  });
});

interface StartTaskBranchOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly localPath: string;
  readonly fullName: string;
  readonly branch: string;
  readonly startPoint?: string;
}

const startTaskBranch = Effect.fn("codingWorkspace.startTaskBranch")(function* ({
  wrapper,
  localPath,
  fullName,
  branch,
  startPoint,
}: StartTaskBranchOptions) {
  const prepared = yield* wrapper
    .executeCommand({
      cwd: localPath,
      command: `git remote set-url origin ${shellQuote(`https://github.com/${fullName}.git`)} && git -c core.hooksPath=/dev/null checkout -b ${shellQuote(branch)} --no-track${startPoint === undefined ? "" : ` ${shellQuote(startPoint)}`}`,
    })
    .pipe(environmentFailure("create the branch for this task"));
  if (prepared.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't create the branch for this task.",
    });
  }
  const base = yield* wrapper.executeCommand({ cwd: localPath, command: "git rev-parse HEAD" });
  if (base.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't read the commit this work starts from.",
    });
  }

  return base.stdout.trim();
});

interface ClaimRepositoryBranchOptions {
  readonly access: RepositoryAccess;
  readonly branchName: string;
  readonly bypassCache: boolean;
  readonly empty: boolean;
  readonly localPath: string;
  readonly sandboxId: string;
  readonly wrapper: VercelSandboxInstance;
  readonly existing?: MemberAgentConversationCodingRepository;
  readonly startPoint?: string;
}

export const claimRepositoryBranch = Effect.fn("codingWorkspace.claimRepositoryBranch")(function* ({
  access,
  branchName,
  bypassCache,
  empty,
  localPath,
  sandboxId,
  wrapper,
  existing,
  startPoint,
}: ClaimRepositoryBranchOptions) {
  const db = yield* PrismaService;

  const url = repositoryGitUrl(access.repository.fullName);
  const remoteBranchList = yield* withReadCredential(repositoryCredential(access), (header) =>
    runIsolatedGit({
      sandbox: wrapper,
      cwd: localPath,
      url,
      header,
      args: ["ls-remote", "--heads", url, "refs/heads/reintersect/*"],
    }).pipe(environmentFailure("list the branches already in use")),
  );
  if (remoteBranchList.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't list the branches already in use.",
    });
  }
  const branchList = yield* wrapper.executeCommand({
    cwd: localPath,
    command: "git branch --all --format='%(refname:short)'",
  });
  if (branchList.exitCode !== 0) {
    return yield* new CodingEnvironmentUnavailableError({
      message: "The coding environment couldn't list the local branches.",
    });
  }
  const occupiedRemoteBranches = [
    ...branchList.stdout.split("\n").map((name) => name.trim().replace(/^origin\//, "")),
    ...remoteBranchList.stdout.split("\n").map(
      (line) =>
        line
          .trim()
          .split(/\s+/)[1]
          ?.replace(/^refs\/heads\//, "") ?? "",
    ),
  ].filter(Boolean);

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRawUnsafe(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0)) IS NULL AS acquired",
        access.repository.repositoryId,
      );
      const claimedBranches = yield* db.memberAgentConversationCodingRepository.findMany({
        where: { githubRepositoryId: access.repository.repositoryId, branchName: { not: null } },
        select: { branchName: true },
      });
      const occupied = new Set([
        ...occupiedRemoteBranches,
        ...claimedBranches.map(({ branchName: claimedBranch }) => claimedBranch ?? ""),
      ]);
      const branch =
        [branchName, ...Array.makeBy(99, (index) => `${branchName}-${index + 2}`)].find(
          (candidate) => !occupied.has(candidate),
        ) ?? `${branchName}-101`;
      const baseSha = yield* Effect.if(empty, {
        onTrue: () => Effect.succeed(null),
        onFalse: () =>
          startTaskBranch({
            wrapper,
            localPath,
            fullName: access.repository.fullName,
            branch,
            startPoint,
          }),
      });

      const data = {
        sandboxId,
        cacheBypassed: bypassCache,
        githubInstallationId: access.installationId,
        githubRepositoryId: access.repository.repositoryId,
        owner: access.repository.owner,
        name: access.repository.name,
        localPath,
        defaultBranch: access.repository.defaultBranch,
        baseSha,
        branchName: branch,
        branchHanded: false,
        publishedHeadSha: null,
        publishedSourceHeadSha: null,
        pullRequestNumber: null,
        pullRequestUrl: null,
        pullRequestState: null,
        configurationOfferedAt: null,
      };

      if (existing === undefined) {
        return yield* db.memberAgentConversationCodingRepository.create({ data });
      }

      yield* db.memberAgentConversationCodingReviewSnapshot.deleteMany({
        where: { repositoryId: existing.id },
      });

      return yield* db.memberAgentConversationCodingRepository.update({
        where: { id: existing.id },
        data,
      });
    }),
  );
});
