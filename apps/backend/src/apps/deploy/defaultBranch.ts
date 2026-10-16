import type { RefreshTrustDefaultBranchOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { resolveGithubRepository } from "#apps/registry/githubRepository";

export const refreshTrustDefaultBranch = Effect.fn("apps.deploy.refreshDefaultBranch")(function* ({
  workspaceId,
  repository,
  repositoryId,
  trusts,
}: RefreshTrustDefaultBranchOptions) {
  const db = yield* PrismaService;

  const current = yield* resolveGithubRepository({ orgId: workspaceId, repository });
  const defaultBranch = current.pipe(
    Option.filter((found) => found.repositoryId === repositoryId),
    Option.map((found) => found.defaultBranch),
  );

  yield* Effect.annotateCurrentSpan({
    "github.default_branch_found": Option.isSome(defaultBranch),
  });

  if (Option.isNone(defaultBranch)) return trusts;

  const latest = defaultBranch.value;
  const stale = Array.filter(trusts, (trust) => trust.defaultBranch !== latest);

  if (Array.isNonEmptyReadonlyArray(stale)) {
    yield* db.appGithubTrust.updateMany({
      where: { id: { in: Array.map(stale, ({ id }) => id) } },
      data: { defaultBranch: latest },
    });
  }

  return Array.map(trusts, (trust) => ({ ...trust, defaultBranch: latest }));
});
