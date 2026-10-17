import type {
  CodeStorageArchiveOptions,
  CodeStorageBranchPage,
  CodeStorageGitCredential,
  CodeStorageRepository,
  CodeStorageRepositoryCreated,
  CodeStorageRepositoryDeleted,
  CodeStorageRepositoryPage,
  CodeStorageSendOptions,
  CreateCodeStorageRepositoryOptions,
  ListCodeStorageBranchesOptions,
  ListCodeStorageRepositoriesOptions,
  MintCodeStorageGitCredentialOptions,
} from "./types";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Array, Config, Effect, Option, Stream } from "effect";
import {
  CODE_STORAGE_API_KEY_CONFIG,
  CODE_STORAGE_GIT_CREDENTIAL_LIFETIME,
  CODE_STORAGE_GIT_USERNAME,
  CODE_STORAGE_READ_RETRY,
  CODE_STORAGE_REQUEST_TIMEOUT,
  CODE_STORAGE_TOKEN_LIFETIME,
} from "./constants";
import { CodeStorageAlreadyExistsError, isRetryableCodeStorageFailure } from "./errors";
import { codeStorageUnavailable, decodeBody, isSuccessStatus, rejectResponse } from "./http";
import { codeStorageConfigurationError, importCodeStorageSigningKey } from "./key";
import {
  archiveRequest,
  createRepositoryRequest,
  deleteRepositoryRequest,
  detachUpstreamRequest,
  GIT_READ_SCOPES,
  GIT_READ_WRITE_SCOPES,
  getRepositoryRequest,
  listBranchesRequest,
  listRepositoriesRequest,
  pullUpstreamRequest,
} from "./requests";
import { gitBasicAuthorization, signCodeStorageToken } from "./token";
import { codeStorageRemoteUrl } from "./urls";
import {
  nextCursorOf,
  toCodeStorageBranch,
  toCodeStorageRepositorySummary,
  WireBranchListSchema,
  WireMessageSchema,
  WireRepositoryCreatedSchema,
  WireRepositoryDeletedSchema,
  WireRepositoryListSchema,
  WireRepositorySchema,
} from "./wire";

const HTTP_CREATED = 201;

const READ_RETRY = { schedule: CODE_STORAGE_READ_RETRY, while: isRetryableCodeStorageFailure };

export class CodeStorage extends Effect.Service<CodeStorage>()(
  "@reintersect/effect/services/CodeStorage",
  {
    effect: Effect.gen(function* () {
      const encodedKey = yield* Config.redacted(CODE_STORAGE_API_KEY_CONFIG).pipe(
        Effect.mapError(() => codeStorageConfigurationError("missing")),
      );
      const httpClient = yield* HttpClient.HttpClient;

      const signingKey = yield* importCodeStorageSigningKey(encodedKey);

      const send = Effect.fn("codeStorage.send")(function* (options: CodeStorageSendOptions) {
        yield* Effect.annotateCurrentSpan("code_storage.operation", options.operation);

        const { token } = yield* signCodeStorageToken({
          key: signingKey,
          operation: options.operation,
          scopes: options.scopes,
          repository: options.repository,
          lifetime: CODE_STORAGE_TOKEN_LIFETIME,
        });
        const unavailable = (reason: "network" | "timeout") =>
          codeStorageUnavailable({
            operation: options.operation,
            repository: options.repository,
            reason,
          });

        return yield* httpClient
          .execute(HttpClientRequest.bearerToken(options.request, token))
          .pipe(
            Effect.catchTags({
              RequestError: (error) =>
                error.reason === "Transport"
                  ? Effect.fail(unavailable("network"))
                  : Effect.die(error),
              ResponseError: () => Effect.fail(unavailable("network")),
            }),
            Effect.tap((response) =>
              Effect.annotateCurrentSpan("code_storage.status", response.status),
            ),
            Effect.flatMap((response) =>
              Effect.if(isSuccessStatus(response.status), {
                onTrue: () => Effect.succeed(response),
                onFalse: () => rejectResponse(options, response),
              }),
            ),
            Effect.timeoutFail({
              duration: CODE_STORAGE_REQUEST_TIMEOUT,
              onTimeout: () => unavailable("timeout"),
            }),
          );
      });

      const createRepository = Effect.fn("codeStorage.createRepository")(function* (
        options: CreateCodeStorageRepositoryOptions,
      ) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", options.name);

        const response = yield* send(createRepositoryRequest(options)).pipe(
          Effect.catchTag("CodeStorageConflictError", (conflict) =>
            Effect.fail(
              new CodeStorageAlreadyExistsError({
                operation: "createRepository",
                repository: options.name,
                code: conflict.code,
                message: "code.storage already has this repository with a different upstream",
              }),
            ),
          ),
        );
        const created = yield* decodeBody({
          operation: "createRepository",
          repository: options.name,
          schema: WireRepositoryCreatedSchema,
        })(response);

        return {
          name: created.repo_name,
          created: response.status === HTTP_CREATED,
        } satisfies CodeStorageRepositoryCreated;
      });

      const listBranches = Effect.fn("codeStorage.listBranches")(function* (
        options: ListCodeStorageBranchesOptions,
      ) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", options.repository);

        const page = yield* send(listBranchesRequest(options)).pipe(
          Effect.flatMap(
            decodeBody({
              operation: "listBranches",
              repository: options.repository,
              schema: WireBranchListSchema,
            }),
          ),
          Effect.retry(READ_RETRY),
        );

        return {
          branches: Array.map(page.branches, toCodeStorageBranch),
          nextCursor: nextCursorOf(page),
        } satisfies CodeStorageBranchPage;
      });

      const getRepository = Effect.fn("codeStorage.getRepository")(function* (name: string) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", name);

        const found = yield* send(getRepositoryRequest(name)).pipe(
          Effect.flatMap(
            decodeBody({
              operation: "getRepository",
              repository: name,
              schema: WireRepositorySchema,
            }),
          ),
          Effect.retry(READ_RETRY),
          Effect.map(Option.some),
          Effect.catchTag("CodeStorageNotFoundError", () => Effect.succeedNone),
        );

        return yield* Effect.transposeMapOption(found, (repository) =>
          listBranches({ repository: name, limit: 1 }).pipe(
            Effect.map(
              ({ branches }) =>
                ({
                  ...toCodeStorageRepositorySummary(repository),
                  empty: Array.isEmptyReadonlyArray(branches),
                }) satisfies CodeStorageRepository,
            ),
          ),
        );
      });

      const deleteRepository = Effect.fn("codeStorage.deleteRepository")(function* (name: string) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", name);

        const deleted = yield* send(deleteRepositoryRequest(name)).pipe(
          Effect.flatMap(
            decodeBody({
              operation: "deleteRepository",
              repository: name,
              schema: WireRepositoryDeletedSchema,
            }),
          ),
          Effect.as(true),
          Effect.catchTag("CodeStorageNotFoundError", () => Effect.succeed(false)),
        );

        return { deleted } satisfies CodeStorageRepositoryDeleted;
      });

      const listRepositories = Effect.fn("codeStorage.listRepositories")(function* (
        options: ListCodeStorageRepositoriesOptions = {},
      ) {
        const page = yield* send(listRepositoriesRequest(options)).pipe(
          Effect.flatMap(
            decodeBody({ operation: "listRepositories", schema: WireRepositoryListSchema }),
          ),
          Effect.retry(READ_RETRY),
        );

        return {
          repositories: Array.map(page.repos, toCodeStorageRepositorySummary),
          nextCursor: nextCursorOf(page),
        } satisfies CodeStorageRepositoryPage;
      });

      const archive = Effect.fn("codeStorage.archive")(function* (
        options: CodeStorageArchiveOptions,
      ) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", options.repository);

        const response = yield* send(archiveRequest(options)).pipe(Effect.retry(READ_RETRY));

        return response.stream.pipe(
          Stream.catchTag("ResponseError", () =>
            Stream.fail(
              codeStorageUnavailable({
                operation: "archive",
                repository: options.repository,
                reason: "network",
              }),
            ),
          ),
        );
      });

      const pullUpstream = Effect.fn("codeStorage.pullUpstream")(function* (name: string) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", name);

        yield* send(pullUpstreamRequest(name)).pipe(
          Effect.flatMap(
            decodeBody({ operation: "pullUpstream", repository: name, schema: WireMessageSchema }),
          ),
        );
      });

      const detachUpstream = Effect.fn("codeStorage.detachUpstream")(function* (name: string) {
        yield* Effect.annotateCurrentSpan("code_storage.repository", name);

        yield* send(detachUpstreamRequest(name)).pipe(
          Effect.flatMap(
            decodeBody({
              operation: "detachUpstream",
              repository: name,
              schema: WireMessageSchema,
            }),
          ),
        );
      });

      const mintGitCredential = Effect.fn("codeStorage.mintGitCredential")(function* (
        options: MintCodeStorageGitCredentialOptions,
      ) {
        yield* Effect.annotateCurrentSpan({
          "code_storage.repository": options.repository,
          "code_storage.git_access": options.access,
        });

        const { token, expiresAt } = yield* signCodeStorageToken({
          key: signingKey,
          operation: "mintGitCredential",
          scopes: options.access === "write" ? GIT_READ_WRITE_SCOPES : GIT_READ_SCOPES,
          repository: options.repository,
          refPolicies: options.refPolicies,
          lifetime: CODE_STORAGE_GIT_CREDENTIAL_LIFETIME,
        });

        return {
          username: CODE_STORAGE_GIT_USERNAME,
          password: token,
          authorization: gitBasicAuthorization(token),
          remoteUrl: codeStorageRemoteUrl(options),
          expiresAt,
        } satisfies CodeStorageGitCredential;
      });

      return {
        createRepository,
        getRepository,
        deleteRepository,
        listRepositories,
        listBranches,
        archive,
        pullUpstream,
        detachUpstream,
        mintGitCredential,
      };
    }),
    dependencies: [FetchHttpClient.layer],
  },
) {}
