import type {
  CreateHostedRepositoryOptions,
  GithubRepositoryTarget,
  HostedRepositoryCreated,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { HOSTED_REPOSITORY_DEFAULT_BRANCH } from "./constants";
import { HostedRepositoryProviderUnavailableError } from "./errors";
import { createGithubRepositoryNamed, resolveGithubTarget } from "./githubTarget";
import { HostedRepositoryProviderChoice } from "./model";
import { codeStorageRepositoryName } from "./naming";
import { HOSTED_REPOSITORY_SELECT, toHostedRepositoryRecord } from "./records";
import { chooseHostedRepositoryProvider } from "./rules";
import { codeStorageAvailable, currentCodeStorageNamespace, requireCodeStorage } from "./storage";

interface CreateOnGithubOptions extends CreateHostedRepositoryOptions {
  readonly target: GithubRepositoryTarget;
}

const createOnGithub = Effect.fn("hostedRepositories.createOnGithub")(function* (
  options: CreateOnGithubOptions,
) {
  const db = yield* PrismaService;

  const created = yield* createGithubRepositoryNamed({
    target: options.target,
    name: options.name,
    exactName: false,
  });
  const row = yield* db.hostedRepository.create({
    data: {
      organizationId: options.workspaceId,
      createdByMemberId: options.creatorMemberId,
      kind: options.kind,
      provider: "GitHub",
      name: created.name,
      githubOwner: created.owner,
      githubName: created.name,
      githubRepositoryId: created.repositoryId,
      defaultBranch: created.defaultBranch,
    },
    select: HOSTED_REPOSITORY_SELECT,
  });

  return yield* toHostedRepositoryRecord(row);
});

const createOnCodeStorage = Effect.fn("hostedRepositories.createOnCodeStorage")(function* (
  options: CreateHostedRepositoryOptions,
) {
  const db = yield* PrismaService;
  const codeStorage = yield* requireCodeStorage;

  const id = createId();
  const namespace = yield* currentCodeStorageNamespace;
  const codeStorageName = codeStorageRepositoryName({
    namespace,
    workspaceId: options.workspaceId,
    repositoryId: id,
  });

  yield* codeStorage.createRepository({
    name: codeStorageName,
    defaultBranch: HOSTED_REPOSITORY_DEFAULT_BRANCH,
  });

  const row = yield* db.hostedRepository.create({
    data: {
      id,
      organizationId: options.workspaceId,
      createdByMemberId: options.creatorMemberId,
      kind: options.kind,
      provider: "CodeStorage",
      name: options.name,
      codeStorageName,
      defaultBranch: HOSTED_REPOSITORY_DEFAULT_BRANCH,
    },
    select: HOSTED_REPOSITORY_SELECT,
  });

  return yield* toHostedRepositoryRecord(row);
});

export const createHostedRepository = Effect.fn("hostedRepositories.create")(function* (
  options: CreateHostedRepositoryOptions,
) {
  yield* Effect.annotateCurrentSpan({
    "hosted_repository.kind": options.kind,
    "hosted_repository.prefer_github": options.preferGithub,
  });

  const storageAvailable = yield* codeStorageAvailable;
  const github = yield* Effect.if(options.preferGithub, {
    onTrue: () => resolveGithubTarget(options.workspaceId).pipe(Effect.map(Option.some)),
    onFalse: () => Effect.succeedNone,
  });
  const choice = chooseHostedRepositoryProvider({
    github,
    codeStorageAvailable: storageAvailable,
  });

  yield* Effect.annotateCurrentSpan("hosted_repository.provider", choice._tag);

  return yield* HostedRepositoryProviderChoice.$match(choice, {
    GitHub: ({ target }) =>
      createOnGithub({ ...options, target }).pipe(
        Effect.map(
          (repository) =>
            ({
              repository,
              githubUnavailableReason: Option.none(),
            }) satisfies HostedRepositoryCreated,
        ),
      ),
    CodeStorage: ({ githubUnavailableReason }) =>
      createOnCodeStorage(options).pipe(
        Effect.map(
          (repository) =>
            ({ repository, githubUnavailableReason }) satisfies HostedRepositoryCreated,
        ),
      ),
    Unavailable: () =>
      Effect.fail(
        new HostedRepositoryProviderUnavailableError({
          provider: "CodeStorage",
          message: "No repository provider is available for this workspace",
        }),
      ),
  });
});
