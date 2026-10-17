import type { HostedRepositoryGithubLocation } from "./model";
import type {
  HostedRepositoryAccess,
  HostedRepositoryCredentialsOptions,
  HostedRepositoryGitCredential,
  HostedRepositoryRecord,
  LoadHostedRepositoryOptions,
  RecordHostedPushOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import {
  GITHUB_GIT_ORIGIN,
  GITHUB_GIT_READ_PERMISSIONS,
  GITHUB_GIT_USERNAME,
  GITHUB_GIT_WRITE_PERMISSIONS,
  GithubRepositoriesApp,
} from "#services/githubRepositoriesApp/index";
import { CODE_STORAGE_NO_FORCE_PUSH } from "./constants";
import { HostedRepositoryForbiddenError, HostedRepositoryNotFoundError } from "./errors";
import { HostedRepositoryLocation } from "./model";
import { basicAuthorization, HOSTED_REPOSITORY_SELECT, toHostedRepositoryRecord } from "./records";
import { mayUseHostedRepository } from "./rules";
import { requireCodeStorage } from "./storage";

const notFound = (repositoryId: string) =>
  new HostedRepositoryNotFoundError({
    repositoryId,
    message: "This repository doesn't exist in the workspace",
  });

export const findHostedRepository = Effect.fn("hostedRepositories.find")(function* (
  repositoryId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.hostedRepository.findUnique({
    where: { id: repositoryId },
    select: HOSTED_REPOSITORY_SELECT,
  });

  return yield* Effect.transposeMapOption(Option.fromNullable(row), toHostedRepositoryRecord);
});

export const requireHostedRepository = Effect.fn("hostedRepositories.require")(function* (
  repositoryId: string,
) {
  const found = yield* findHostedRepository(repositoryId);

  return yield* Option.match(found, {
    onNone: () => Effect.fail(notFound(repositoryId)),
    onSome: Effect.succeed,
  });
});

export const loadHostedRepository = Effect.fn("hostedRepositories.load")(function* ({
  repositoryId,
  workspaceId,
  memberId,
}: LoadHostedRepositoryOptions) {
  const db = yield* PrismaService;

  const [row, member] = yield* Effect.all(
    [
      db.hostedRepository.findFirst({
        where: { id: repositoryId, organizationId: workspaceId },
        select: HOSTED_REPOSITORY_SELECT,
      }),
      db.member.findFirst({
        where: { id: memberId, organizationId: workspaceId, deactivated: false },
        select: { role: true },
      }),
    ],
    { concurrency: 2 },
  );
  const found = yield* Option.match(Option.fromNullable(row), {
    onNone: () => Effect.fail(notFound(repositoryId)),
    onSome: toHostedRepositoryRecord,
  });
  const allowed = Option.exists(Option.fromNullable(member), ({ role }) =>
    mayUseHostedRepository({ repository: found, memberId, role }),
  );

  if (!allowed) {
    return yield* new HostedRepositoryForbiddenError({
      repositoryId,
      message: "Only workspace admins, the repository's creator and the app's owner can use it",
    });
  }

  return found;
});

interface CodeStorageCredentialOptions {
  readonly name: string;
  readonly access: HostedRepositoryAccess;
}

const codeStorageCredential = Effect.fn("hostedRepositories.codeStorageCredential")(function* ({
  name,
  access,
}: CodeStorageCredentialOptions) {
  const codeStorage = yield* requireCodeStorage;

  const credential = yield* codeStorage.mintGitCredential({
    repository: name,
    access,
    refPolicies: access === "write" ? CODE_STORAGE_NO_FORCE_PUSH : undefined,
  });

  return {
    provider: "CodeStorage",
    remoteUrl: credential.remoteUrl,
    username: credential.username,
    password: credential.password,
    authorization: credential.authorization,
    expiresAt: credential.expiresAt,
  } satisfies HostedRepositoryGitCredential;
});

interface GithubCredentialOptions {
  readonly location: HostedRepositoryGithubLocation;
  readonly access: HostedRepositoryAccess;
}

const githubCredential = Effect.fn("hostedRepositories.githubCredential")(function* ({
  location,
  access,
}: GithubCredentialOptions) {
  const github = yield* GithubRepositoriesApp;

  const installation = yield* github.installationFor(location.owner);
  const { token, expiresAt } = yield* github.scopedToken({
    installationId: installation.installationId,
    repositoryIds: [location.repositoryId],
    permissions: access === "write" ? GITHUB_GIT_WRITE_PERMISSIONS : GITHUB_GIT_READ_PERMISSIONS,
  });

  return {
    provider: "GitHub",
    remoteUrl: `${GITHUB_GIT_ORIGIN}/${location.owner}/${location.name}.git`,
    username: GITHUB_GIT_USERNAME,
    password: token,
    authorization: basicAuthorization(GITHUB_GIT_USERNAME, token),
    expiresAt,
  } satisfies HostedRepositoryGitCredential;
});

export const hostedRepositoryCredentials = Effect.fn("hostedRepositories.credentialsFor")(
  function* ({ repository, access }: HostedRepositoryCredentialsOptions) {
    yield* Effect.annotateCurrentSpan({
      "hosted_repository.id": repository.id,
      "hosted_repository.provider": repository.location._tag,
      "hosted_repository.access": access,
    });

    return yield* HostedRepositoryLocation.$match(repository.location, {
      CodeStorage: ({ name }) => codeStorageCredential({ name, access }),
      GitHub: (location) => githubCredential({ location, access }),
    });
  },
);

export const recordHostedPush = Effect.fn("hostedRepositories.recordPush")(function* ({
  repository,
  headSha,
  bootstrap,
}: RecordHostedPushOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const { count } = yield* db.hostedRepository.updateMany({
    where: { id: repository.id, status: "Active", ...(bootstrap && { headSha: null }) },
    data: { headSha, lastPushedAt: now },
  });

  yield* Effect.annotateCurrentSpan({
    "hosted_repository.id": repository.id,
    "hosted_repository.bootstrap": bootstrap,
    "hosted_repository.recorded": count > 0,
  });

  return count > 0;
});

export const retireHostedRepository = Effect.fn("hostedRepositories.retire")(function* (
  repository: HostedRepositoryRecord,
) {
  const db = yield* PrismaService;

  if (repository.status !== "Moved") return false;

  yield* HostedRepositoryLocation.$match(repository.location, {
    CodeStorage: ({ name }) =>
      requireCodeStorage.pipe(Effect.flatMap((codeStorage) => codeStorage.deleteRepository(name))),
    GitHub: () => Effect.void,
  });

  const now = new Date(yield* Clock.currentTimeMillis);
  const { count } = yield* db.hostedRepository.updateMany({
    where: { id: repository.id, provider: "CodeStorage", status: "Moved" },
    data: { status: "Retired", retiredAt: now },
  });

  return count > 0;
});
