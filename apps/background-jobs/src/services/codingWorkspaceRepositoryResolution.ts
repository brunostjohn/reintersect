import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { RepositoryOptions } from "./codingWorkspaceTypes";
import { posix } from "node:path";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Match, Option, Order, pipe, Ref } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { GithubCoding } from "#services/githubCoding";
import { runtimeSandboxText, visibleRuntimeText } from "./codingWorkspaceHelpers";
import { sandbox } from "./codingWorkspaceSandbox";
import {
  CodingRepositoryAccessCache,
  CodingTouchedRepositories,
  SANDBOX_WORKSPACE_DIR,
} from "./codingWorkspaceTypes";

export const assertRepositoryAccess = Effect.fn("codingWorkspace.assertRepositoryAccess")(
  function* (repositoryId: string) {
    const { conversationId } = yield* CodingConversationContext;
    const currentUser = yield* CurrentUser;
    const github = yield* GithubCoding;
    const accessCache = yield* Effect.serviceOption(CodingRepositoryAccessCache);

    const revalidated = yield* Option.match(accessCache, {
      onNone: () => Effect.succeed(false),
      onSome: (cache) =>
        Ref.get(cache).pipe(
          Effect.map((current) => current.get(conversationId)?.has(repositoryId) === true),
        ),
    });
    if (revalidated) return;

    yield* github.accessRepository({ orgId: currentUser.orgId, repositoryId });

    yield* Option.match(accessCache, {
      onNone: () => Effect.void,
      onSome: (cache) =>
        Ref.update(cache, (current) => {
          const updated = new Map(current);
          updated.set(
            conversationId,
            new Set([...(current.get(conversationId) ?? []), repositoryId]),
          );

          return updated;
        }),
    });
  },
);

export const markRepositoryTouched = Effect.fn("codingWorkspace.markRepositoryTouched")(function* (
  githubRepositoryId: string,
) {
  const { conversationId } = yield* CodingConversationContext;
  const touched = yield* CodingTouchedRepositories;

  yield* Ref.update(touched, (current) => {
    const updated = new Map(current);
    updated.set(
      conversationId,
      new Set([...(current.get(conversationId) ?? []), githubRepositoryId]),
    );

    return updated;
  });
});

export const openedRepositories = Effect.fn("codingWorkspace.openedRepositories")(function* (
  sandboxId: string,
) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandboxId },
    orderBy: { createdAt: "asc" },
  });
});

const longestLocalPath = Order.reverse(
  Order.mapInput(
    Order.number,
    (repo: MemberAgentConversationCodingRepository) => repo.localPath.length,
  ),
);

const openRepositoryForms = (rows: ReadonlyArray<MemberAgentConversationCodingRepository>) =>
  Array.map(
    rows,
    (repo) =>
      `${repo.githubRepositoryId} (${repo.owner}/${repo.name}, ${visibleRuntimeText(repo.localPath)})`,
  );

interface ResolveWorkspacePathOptions {
  readonly sandboxId: string;
  readonly requested: string;
}

export const resolveWorkspacePath = Effect.fn("codingWorkspace.resolveWorkspacePath")(function* (
  options: ResolveWorkspacePathOptions,
) {
  const rows = yield* openedRepositories(options.sandboxId);

  const requested = runtimeSandboxText(options.requested.trim());
  const base = rows.length === 1 ? rows[0].localPath : SANDBOX_WORKSPACE_DIR;
  const absolute = posix.resolve(base, requested === "" ? "." : requested);
  const containing = pipe(
    rows,
    Array.filter(
      (repo) => absolute === repo.localPath || absolute.startsWith(`${repo.localPath}/`),
    ),
    Array.sortBy(longestLocalPath),
    Array.head,
  );
  const root = Option.match(containing, {
    onNone: () => SANDBOX_WORKSPACE_DIR,
    onSome: (repo) => repo.localPath,
  });

  return { absolute, root, repository: containing, repositories: rows };
});

interface RepositoryNotOpenOptions {
  readonly sandboxId: string;
  readonly message: string;
}

const repositoryNotOpen = Effect.fn("codingWorkspace.repositoryNotOpen")(function* (
  options: RepositoryNotOpenOptions,
) {
  const rows = yield* openedRepositories(options.sandboxId);
  if (rows.length === 0) {
    return yield* new CodingActionableError({
      code: "REPOSITORY_NOT_OPEN",
      message: options.message,
      suggestedRecovery: "Call OpenRepository first.",
    });
  }

  return yield* new CodingActionableError({
    code: "REPOSITORY_NOT_OPEN",
    message: options.message,
    acceptedForms: openRepositoryForms(rows),
    suggestedRecovery:
      "Pass the repository ID or a path inside its workDir, or open the repository first.",
  });
});

const onlyOpenRepository = Effect.fn("codingWorkspace.onlyOpenRepository")(function* (
  sandboxId: string,
) {
  const rows = yield* openedRepositories(sandboxId);

  return yield* Match.value(rows.length).pipe(
    Match.when(0, () =>
      Effect.fail(
        new CodingActionableError({
          code: "REPOSITORY_NOT_OPEN",
          message: "No repository is open.",
          suggestedRecovery: "Call OpenRepository first.",
        }),
      ),
    ),
    Match.when(1, () => Effect.succeed(rows[0])),
    Match.orElse(() =>
      Effect.fail(
        new CodingActionableError({
          code: "REPOSITORY_AMBIGUOUS",
          message: "Several repositories are open, so repositoryId is required.",
          acceptedForms: openRepositoryForms(rows),
          suggestedRecovery: "Pass the repository ID or its workDir from OpenRepository.",
        }),
      ),
    ),
  );
});

interface SelectRepositoryOptions {
  readonly sandboxId: string;
  readonly selector: string;
}

const repositoryAtPath = Effect.fn("codingWorkspace.repositoryAtPath")(function* (
  options: SelectRepositoryOptions,
) {
  const resolved = yield* resolveWorkspacePath({
    sandboxId: options.sandboxId,
    requested: options.selector,
  });

  return yield* Option.match(resolved.repository, {
    onNone: () =>
      repositoryNotOpen({
        sandboxId: options.sandboxId,
        message: `No open repository contains the path "${visibleRuntimeText(options.selector)}".`,
      }),
    onSome: Effect.succeed,
  });
});

const repositoryById = Effect.fn("codingWorkspace.repositoryById")(function* (
  options: SelectRepositoryOptions,
) {
  const db = yield* PrismaService;

  const found = yield* db.memberAgentConversationCodingRepository.findUnique({
    where: {
      sandboxId_githubRepositoryId: {
        sandboxId: options.sandboxId,
        githubRepositoryId: options.selector,
      },
    },
  });

  return yield* Option.match(Option.fromNullable(found), {
    onNone: () =>
      repositoryNotOpen({
        sandboxId: options.sandboxId,
        message: `No open repository has the ID "${options.selector}".`,
      }),
    onSome: Effect.succeed,
  });
});

export const repository = Effect.fn("codingWorkspace.repository")(function* (
  options: RepositoryOptions,
  touchTurn = true,
) {
  const { row, wrapper } = yield* sandbox({ touchTurn });

  const repo = yield* Option.match(Option.fromNullable(options.repositoryId), {
    onNone: () => onlyOpenRepository(row.id),
    onSome: (selector) =>
      runtimeSandboxText(selector).startsWith("/")
        ? repositoryAtPath({ sandboxId: row.id, selector })
        : repositoryById({ sandboxId: row.id, selector }),
  });

  yield* assertRepositoryAccess(repo.githubRepositoryId);

  return { repo, sandbox: wrapper };
});
