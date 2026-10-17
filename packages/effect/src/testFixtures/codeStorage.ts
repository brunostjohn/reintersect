import type {
  CodeStorageBranch,
  CodeStorageError,
  CodeStorageInvalidRequestError,
  CodeStorageOperation,
  CodeStorageRateLimitedError,
  CodeStorageRepositorySummary,
  CodeStorageUnauthorizedError,
  CodeStorageUnavailableError,
} from "#services/codeStorage/index";
import { Buffer } from "node:buffer";
import {
  Array,
  Clock,
  Context,
  Duration,
  Effect,
  HashMap,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
} from "effect";
import {
  CODE_STORAGE_GIT_CREDENTIAL_LIFETIME,
  CODE_STORAGE_GIT_USERNAME,
  CodeStorage,
  CodeStorageNotFoundError,
  codeStorageRemoteUrl,
} from "#services/codeStorage/index";

type CodeStorageService = Parameters<typeof CodeStorage.make>[0];

export type CodeStorageInjectedFailure =
  | CodeStorageUnavailableError
  | CodeStorageRateLimitedError
  | CodeStorageUnauthorizedError
  | CodeStorageInvalidRequestError
  | CodeStorageError;

export type CodeStorageFailableOperation = Exclude<CodeStorageOperation, "mintGitCredential">;

export interface CodeStorageRecordedCall {
  readonly operation: CodeStorageOperation;
  readonly repository?: string;
}

export interface CodeStorageTestService {
  readonly calls: Effect.Effect<ReadonlyArray<CodeStorageRecordedCall>>;
  readonly repositories: Effect.Effect<ReadonlyArray<CodeStorageRepositorySummary>>;
  readonly setBranches: (
    repository: string,
    branches: ReadonlyArray<CodeStorageBranch>,
  ) => Effect.Effect<void>;
  readonly failNext: (
    operation: CodeStorageFailableOperation,
    error: CodeStorageInjectedFailure,
  ) => Effect.Effect<void>;
}

export class CodeStorageTest extends Context.Tag("@reintersect/effect/testFixtures/codeStorage")<
  CodeStorageTest,
  CodeStorageTestService
>() {}

interface CodeStorageTestStateService {
  readonly calls: Ref.Ref<ReadonlyArray<CodeStorageRecordedCall>>;
  readonly repositories: Ref.Ref<HashMap.HashMap<string, CodeStorageRepositorySummary>>;
  readonly branches: Ref.Ref<HashMap.HashMap<string, ReadonlyArray<CodeStorageBranch>>>;
  readonly failures: Ref.Ref<
    HashMap.HashMap<CodeStorageFailableOperation, CodeStorageInjectedFailure>
  >;
}

class CodeStorageTestState extends Context.Tag(
  "@reintersect/effect/testFixtures/CodeStorageTestState",
)<CodeStorageTestState, CodeStorageTestStateService>() {}

const CodeStorageTestStateLive = Layer.effect(
  CodeStorageTestState,
  Effect.all({
    calls: Ref.make<ReadonlyArray<CodeStorageRecordedCall>>(Array.empty()),
    repositories: Ref.make(HashMap.empty<string, CodeStorageRepositorySummary>()),
    branches: Ref.make(HashMap.empty<string, ReadonlyArray<CodeStorageBranch>>()),
    failures: Ref.make(HashMap.empty<CodeStorageFailableOperation, CodeStorageInjectedFailure>()),
  }),
);

const notFound = (operation: CodeStorageOperation, repository: string) =>
  new CodeStorageNotFoundError({
    operation,
    repository,
    code: "repository_not_found",
    message: `code.storage ${operation} found nothing to act on`,
  });

const CodeStorageTestLive = Layer.effect(
  CodeStorageTest,
  Effect.gen(function* () {
    const state = yield* CodeStorageTestState;

    return {
      calls: Ref.get(state.calls),
      repositories: Ref.get(state.repositories).pipe(
        Effect.map((found) => [...HashMap.values(found)]),
      ),
      setBranches: (repository, branches) =>
        Ref.update(state.branches, HashMap.set(repository, branches)),
      failNext: (operation, error) => Ref.update(state.failures, HashMap.set(operation, error)),
    } satisfies CodeStorageTestService;
  }),
);

const CodeStorageFakeLive = Layer.effect(
  CodeStorage,
  Effect.gen(function* () {
    const state = yield* CodeStorageTestState;

    const record = (operation: CodeStorageOperation, repository?: string) =>
      Ref.update(state.calls, Array.append({ operation, repository }));

    const step = (operation: CodeStorageFailableOperation, repository?: string) =>
      record(operation, repository).pipe(
        Effect.zipRight(
          Ref.modify(state.failures, (failures) => [
            HashMap.get(failures, operation),
            HashMap.remove(failures, operation),
          ]),
        ),
        Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: Effect.fail })),
      );

    const findRepository = (operation: CodeStorageOperation, repository: string) =>
      Ref.get(state.repositories).pipe(
        Effect.flatMap((repositories) => HashMap.get(repositories, repository)),
        Effect.orElseFail(() => notFound(operation, repository)),
      );

    const branchesOf = (repository: string) =>
      Ref.get(state.branches).pipe(
        Effect.map((branches) =>
          HashMap.get(branches, repository).pipe(Option.getOrElse(Array.empty)),
        ),
      );

    const service = {
      createRepository: ({ name, defaultBranch, upstream }) =>
        step("createRepository", name).pipe(
          Effect.zipRight(Clock.currentTimeMillis),
          Effect.flatMap((now) =>
            Ref.modify(state.repositories, (repositories) =>
              HashMap.has(repositories, name)
                ? [false, repositories]
                : [
                    true,
                    HashMap.set(repositories, name, {
                      name,
                      defaultBranch: defaultBranch ?? "main",
                      createdAt: new Date(now),
                      upstream: Option.fromNullable(upstream),
                    }),
                  ],
            ),
          ),
          Effect.map((created) => ({ name, created })),
        ),
      getRepository: (name) =>
        step("getRepository", name).pipe(
          Effect.zipRight(Ref.get(state.repositories)),
          Effect.map((repositories) => HashMap.get(repositories, name)),
          Effect.flatMap((found) =>
            Effect.transposeMapOption(found, (repository) =>
              branchesOf(name).pipe(
                Effect.map((branches) => ({
                  ...repository,
                  empty: Array.isEmptyReadonlyArray(branches),
                })),
              ),
            ),
          ),
        ),
      deleteRepository: (name) =>
        step("deleteRepository", name).pipe(
          Effect.zipRight(
            Ref.modify(state.repositories, (repositories) => [
              HashMap.has(repositories, name),
              HashMap.remove(repositories, name),
            ]),
          ),
          Effect.tap(() => Ref.update(state.branches, HashMap.remove(name))),
          Effect.map((deleted) => ({ deleted })),
        ),
      listRepositories: (options = {}) =>
        step("listRepositories").pipe(
          Effect.zipRight(Ref.get(state.repositories)),
          Effect.map((repositories) => ({
            repositories: Array.filter([...HashMap.values(repositories)], ({ name }) =>
              name.toLowerCase().includes((options.query ?? "").trim().toLowerCase()),
            ),
            nextCursor: Option.none(),
          })),
        ),
      listBranches: ({ repository }) =>
        step("listBranches", repository).pipe(
          Effect.zipRight(findRepository("listBranches", repository)),
          Effect.zipRight(branchesOf(repository)),
          Effect.map((branches) => ({ branches: [...branches], nextCursor: Option.none() })),
        ),
      archive: ({ repository, ref }) =>
        step("archive", repository).pipe(
          Effect.zipRight(findRepository("archive", repository)),
          Effect.as(Stream.make(new TextEncoder().encode(`archive:${repository}@${ref}`))),
        ),
      pullUpstream: (name) =>
        step("pullUpstream", name).pipe(
          Effect.zipRight(findRepository("pullUpstream", name)),
          Effect.asVoid,
        ),
      detachUpstream: (name) =>
        step("detachUpstream", name).pipe(
          Effect.zipRight(findRepository("detachUpstream", name)),
          Effect.flatMap((repository) =>
            Ref.update(
              state.repositories,
              HashMap.set(name, { ...repository, upstream: Option.none() }),
            ),
          ),
        ),
      mintGitCredential: (options) =>
        record("mintGitCredential", options.repository).pipe(
          Effect.zipRight(Clock.currentTimeMillis),
          Effect.map((now) => {
            const password = `test-token:${options.repository}:${options.access}`;

            return {
              username: CODE_STORAGE_GIT_USERNAME,
              password: Redacted.make(password),
              authorization: Redacted.make(
                `Basic ${Buffer.from(`${CODE_STORAGE_GIT_USERNAME}:${password}`).toString("base64")}`,
              ),
              remoteUrl: codeStorageRemoteUrl(options),
              expiresAt: new Date(now + Duration.toMillis(CODE_STORAGE_GIT_CREDENTIAL_LIFETIME)),
            };
          }),
        ),
    } satisfies CodeStorageService;

    return CodeStorage.make(service);
  }),
);

export const CodeStorageTestLayer = Layer.mergeAll(CodeStorageTestLive, CodeStorageFakeLive).pipe(
  Layer.provide(CodeStorageTestStateLive),
);
