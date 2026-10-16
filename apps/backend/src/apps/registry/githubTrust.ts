import type { AddAppGithubTrustPayload, AppGithubTrustPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { dbFailure, loadManagedApp } from "./access";
import { APP_GITHUB_TRUST_SELECT } from "./dto";
import {
  AppGithubRepositoryNotFoundError,
  AppGithubRepositoryUnverifiedError,
  AppGithubTrustNotFoundError,
  AppRegistryLimitError,
} from "./errors";
import { resolveGithubRepository } from "./githubRepository";

const APP_GITHUB_TRUSTS_MAX = 10;

export const addAppGithubTrust = Effect.fn("apps.addGithubTrust")(function* ({
  appId,
  repository,
  ref,
  environment,
  confirmPublic,
}: typeof AddAppGithubTrustPayload.Type) {
  const db = yield* PrismaService;

  const { current } = yield* loadManagedApp({ appId });
  const count = yield* db.appGithubTrust
    .count({ where: { appId } })
    .pipe(Effect.mapError(dbFailure("Failed to count GitHub trusts")));

  if (count >= APP_GITHUB_TRUSTS_MAX) {
    return yield* new AppRegistryLimitError({
      resource: "githubTrusts",
      limit: APP_GITHUB_TRUSTS_MAX,
    });
  }

  const resolved = yield* resolveGithubRepository({ orgId: current.org.id, repository }).pipe(
    Effect.flatten,
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new AppGithubRepositoryNotFoundError({ repository })),
    ),
  );

  if (resolved.source === "public" && confirmPublic !== true) {
    return yield* new AppGithubRepositoryUnverifiedError({ repository: resolved.repository });
  }

  const trust = {
    appId,
    repository: resolved.repository,
    repositoryId: resolved.repositoryId,
    ref: ref ?? null,
    environment: environment ?? null,
  };
  const existing = yield* db.appGithubTrust
    .findFirst({ where: trust, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load GitHub trusts")));
  const { defaultBranch } = resolved;

  if (existing !== null) {
    return yield* db.appGithubTrust
      .update({
        where: { id: existing.id },
        data: { defaultBranch },
        select: APP_GITHUB_TRUST_SELECT,
      })
      .pipe(Effect.mapError(dbFailure("Failed to refresh the GitHub trust")));
  }

  return yield* db.appGithubTrust
    .create({ data: { ...trust, defaultBranch }, select: APP_GITHUB_TRUST_SELECT })
    .pipe(Effect.mapError(dbFailure("Failed to add the GitHub trust")));
});

export const removeAppGithubTrust = Effect.fn("apps.removeGithubTrust")(function* ({
  appId,
  trustId,
}: typeof AppGithubTrustPayload.Type) {
  const db = yield* PrismaService;

  yield* loadManagedApp({ appId });

  const { count } = yield* db.appGithubTrust
    .deleteMany({ where: { id: trustId, appId } })
    .pipe(Effect.mapError(dbFailure("Failed to remove the GitHub trust")));

  if (count === 0) return yield* new AppGithubTrustNotFoundError({ trustId });
});
