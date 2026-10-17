import type {
  CreateGithubRepositoryOptions,
  GithubRepositoriesSendOptions,
  GithubRepositoryReference,
  MintGithubRepositoriesTokenOptions,
  SetGithubRepositoryVariableOptions,
} from "./types";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { Array, Config, Effect, Option, Redacted, type Schema } from "effect";
import {
  GITHUB_API_BASE,
  GITHUB_APPS_BASE,
} from "#services/integrations/adapters/github/constants";
import { signGithubAppJwt } from "#services/workspaceIntegrations/adapters/github/app";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import {
  GITHUB_REPOSITORIES_API_VERSION,
  GITHUB_REPOSITORIES_APP_ID_CONFIG,
  GITHUB_REPOSITORIES_APP_PRIVATE_KEY_CONFIG,
  GITHUB_REPOSITORIES_APP_SLUG_CONFIG,
  GITHUB_REPOSITORIES_REQUEST_TIMEOUT,
  GITHUB_REPOSITORY_CREATE_PERMISSIONS,
  GITHUB_REPOSITORY_METADATA_PERMISSIONS,
  GITHUB_VARIABLES_PERMISSIONS,
} from "./constants";
import {
  GithubRepositoriesAppNotConfiguredError,
  GithubRepositoriesAppNotInstalledError,
  type GithubRepositoriesAppOperation,
  GithubRepositoriesAppPermissionMissingError,
  GithubRepositoriesAppRequestError,
  GithubRepositoriesAppSuspendedError,
  GithubRepositoryNameTakenError,
} from "./errors";
import {
  isNameTaken,
  isSuspended,
  missingPermissions,
  toCreatedRepository,
  toInstallation,
  WireInstallationSchema,
  WireRepositorySchema,
  WireTokenSchema,
  WireValidationFailureSchema,
} from "./wire";

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_SERVER_ERROR = 500;
const HTTP_TOO_MANY_REQUESTS = 429;

const NOT_CONFIGURED = "The Reintersect Repositories GitHub App is not configured";

const notConfigured = () =>
  new GithubRepositoriesAppNotConfiguredError({ message: NOT_CONFIGURED });

const requestFailed = (operation: GithubRepositoriesAppOperation, status?: number) =>
  new GithubRepositoriesAppRequestError({
    operation,
    status,
    retryable:
      status === undefined || status >= HTTP_SERVER_ERROR || status === HTTP_TOO_MANY_REQUESTS,
    message:
      status === undefined
        ? `GitHub could not be reached for ${operation}`
        : `GitHub answered ${status} to ${operation}`,
  });

interface DecodeOptions<A, I> {
  readonly operation: GithubRepositoriesAppOperation;
  readonly schema: Schema.Schema<A, I>;
  readonly expected: ReadonlyArray<number>;
}

const decodeExpected =
  <A, I>({ operation, schema, expected }: DecodeOptions<A, I>) =>
  (response: HttpClientResponse.HttpClientResponse) =>
    Effect.if(Array.contains(expected, response.status), {
      onTrue: () =>
        HttpClientResponse.schemaBodyJson(schema)(response).pipe(
          Effect.mapError(() => requestFailed(operation, response.status)),
        ),
      onFalse: () => Effect.fail(requestFailed(operation, response.status)),
    });

const ensureStatus =
  (operation: GithubRepositoriesAppOperation, expected: ReadonlyArray<number>) =>
  (response: HttpClientResponse.HttpClientResponse) =>
    Effect.if(Array.contains(expected, response.status), {
      onTrue: () => Effect.void,
      onFalse: () => Effect.fail(requestFailed(operation, response.status)),
    });

export class GithubRepositoriesApp extends Effect.Service<GithubRepositoriesApp>()(
  "@reintersect/effect/services/GithubRepositoriesApp",
  {
    effect: Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;

      const appJwt = Effect.all({
        appId: Config.string(GITHUB_REPOSITORIES_APP_ID_CONFIG),
        privateKey: Config.redacted(GITHUB_REPOSITORIES_APP_PRIVATE_KEY_CONFIG),
      }).pipe(
        Effect.mapError(notConfigured),
        Effect.flatMap((options) => signGithubAppJwt(options).pipe(Effect.mapError(notConfigured))),
        Effect.map(Redacted.make),
      );

      const send = Effect.fn("githubRepositoriesApp.send")(function* ({
        operation,
        request,
        bearer,
      }: GithubRepositoriesSendOptions) {
        yield* Effect.annotateCurrentSpan("github.operation", operation);

        const response = yield* httpClient
          .execute(
            request.pipe(
              HttpClientRequest.setHeaders({
                accept: "application/vnd.github+json",
                "user-agent": "Reintersect",
                "x-github-api-version": GITHUB_REPOSITORIES_API_VERSION,
              }),
              HttpClientRequest.bearerToken(bearer),
            ),
          )
          .pipe(
            Effect.catchTags({
              RequestError: () => Effect.fail(requestFailed(operation)),
              ResponseError: () => Effect.fail(requestFailed(operation)),
            }),
            Effect.timeoutFail({
              duration: GITHUB_REPOSITORIES_REQUEST_TIMEOUT,
              onTimeout: () => requestFailed(operation),
            }),
          );

        yield* Effect.annotateCurrentSpan("github.status", response.status);

        return response;
      });

      const installationFor = Effect.fn("githubRepositoriesApp.installationFor")(function* (
        owner: string,
      ) {
        yield* Effect.annotateCurrentSpan("github.owner", owner);

        const bearer = yield* appJwt;
        const response = yield* send({
          operation: "findInstallation",
          request: HttpClientRequest.get(
            `${GITHUB_API_BASE}/orgs/${encodeURIComponent(owner)}/installation`,
          ),
          bearer,
        });

        if (response.status === HTTP_NOT_FOUND) {
          return yield* new GithubRepositoriesAppNotInstalledError({
            owner,
            message: `The Reintersect Repositories app is not installed on ${owner}`,
          });
        }

        const wire = yield* decodeExpected({
          operation: "findInstallation",
          schema: WireInstallationSchema,
          expected: [200],
        })(response);

        if (isSuspended(wire)) {
          return yield* new GithubRepositoriesAppSuspendedError({
            owner,
            message: `The Reintersect Repositories app is suspended on ${owner}`,
          });
        }

        const installation = toInstallation(owner, wire);
        const missing = missingPermissions(installation.permissions);

        if (Array.isNonEmptyReadonlyArray(missing)) {
          return yield* new GithubRepositoriesAppPermissionMissingError({
            owner,
            missing,
            message: `The Reintersect Repositories app on ${owner} lacks ${missing.join(", ")}`,
          });
        }

        return installation;
      });

      const mintToken = Effect.fn("githubRepositoriesApp.mintToken")(function* ({
        installationId,
        permissions,
        repositoryIds = [],
      }: MintGithubRepositoriesTokenOptions) {
        yield* Effect.annotateCurrentSpan("github.installation_id", installationId);

        const bearer = yield* appJwt;
        const response = yield* send({
          operation: "mintToken",
          request: HttpClientRequest.post(
            `${GITHUB_API_BASE}/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
          ).pipe(
            HttpClientRequest.bodyUnsafeJson({
              permissions,
              ...(Array.isNonEmptyReadonlyArray(repositoryIds) && {
                repository_ids: Array.map(repositoryIds, Number),
              }),
            }),
          ),
          bearer,
        });
        const minted = yield* decodeExpected({
          operation: "mintToken",
          schema: WireTokenSchema,
          expected: [201],
        })(response);

        return { token: Redacted.make(minted.token), expiresAt: new Date(minted.expires_at) };
      });

      const revokeToken = Effect.fn("githubRepositoriesApp.revokeToken")(function* (
        token: Redacted.Redacted<string>,
      ) {
        const response = yield* send({
          operation: "revokeToken",
          request: HttpClientRequest.del(`${GITHUB_API_BASE}/installation/token`),
          bearer: token,
        });

        yield* ensureStatus("revokeToken", [204])(response);
      });

      const scopedToken = (options: MintGithubRepositoriesTokenOptions) =>
        Effect.acquireRelease(mintToken(options), ({ token }) =>
          revokeToken(token).pipe(
            logAndIgnoreFailure({
              label: "Could not revoke a Reintersect Repositories token",
              context: { installationId: options.installationId },
            }),
          ),
        );

      const createRepository = Effect.fn("githubRepositoriesApp.createRepository")(
        function* ({ installationId, owner, name, description }: CreateGithubRepositoryOptions) {
          yield* Effect.annotateCurrentSpan({ "github.owner": owner, "github.repository": name });

          const { token } = yield* scopedToken({
            installationId,
            permissions: GITHUB_REPOSITORY_CREATE_PERMISSIONS,
          });
          const response = yield* send({
            operation: "createRepository",
            request: HttpClientRequest.post(
              `${GITHUB_API_BASE}/orgs/${encodeURIComponent(owner)}/repos`,
            ).pipe(
              HttpClientRequest.bodyUnsafeJson({
                name,
                description,
                private: true,
                auto_init: false,
                has_wiki: false,
                has_projects: false,
              }),
            ),
            bearer: token,
          });

          if (response.status === HTTP_UNPROCESSABLE) {
            const failure = yield* HttpClientResponse.schemaBodyJson(WireValidationFailureSchema)(
              response,
            ).pipe(Effect.option);

            if (Option.exists(failure, isNameTaken)) {
              return yield* new GithubRepositoryNameTakenError({
                owner,
                name,
                message: `${owner} already has a repository named ${name}`,
              });
            }
          }

          const created = yield* decodeExpected({
            operation: "createRepository",
            schema: WireRepositorySchema,
            expected: [201],
          })(response);

          return toCreatedRepository(created);
        },
        (effect) => Effect.scoped(effect),
      );

      const repositoryExists = Effect.fn("githubRepositoriesApp.repositoryExists")(
        function* ({ installationId, owner, name }: GithubRepositoryReference) {
          yield* Effect.annotateCurrentSpan({ "github.owner": owner, "github.repository": name });

          const { token } = yield* scopedToken({
            installationId,
            permissions: GITHUB_REPOSITORY_METADATA_PERMISSIONS,
          });
          const response = yield* send({
            operation: "repositoryExists",
            request: HttpClientRequest.get(
              `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
            ),
            bearer: token,
          });

          if (response.status === HTTP_NOT_FOUND) return false;

          yield* ensureStatus("repositoryExists", [200])(response);

          return true;
        },
        (effect) => Effect.scoped(effect),
      );

      const setRepositoryVariable = Effect.fn("githubRepositoriesApp.setRepositoryVariable")(
        function* (options: SetGithubRepositoryVariableOptions) {
          yield* Effect.annotateCurrentSpan({
            "github.repository_id": options.repositoryId,
            "github.variable": options.variable,
          });

          const { token } = yield* scopedToken({
            installationId: options.installationId,
            permissions: GITHUB_VARIABLES_PERMISSIONS,
            repositoryIds: [options.repositoryId],
          });
          const variables = `${GITHUB_API_BASE}/repos/${encodeURIComponent(options.owner)}/${encodeURIComponent(options.name)}/actions/variables`;
          const body = { name: options.variable, value: options.value };

          const created = yield* send({
            operation: "setRepositoryVariable",
            request: HttpClientRequest.post(variables).pipe(HttpClientRequest.bodyUnsafeJson(body)),
            bearer: token,
          });

          if (created.status !== HTTP_CONFLICT) {
            return yield* ensureStatus("setRepositoryVariable", [201])(created);
          }

          const updated = yield* send({
            operation: "setRepositoryVariable",
            request: HttpClientRequest.patch(
              `${variables}/${encodeURIComponent(options.variable)}`,
            ).pipe(HttpClientRequest.bodyUnsafeJson(body)),
            bearer: token,
          });

          yield* ensureStatus("setRepositoryVariable", [204])(updated);
        },
        (effect) => Effect.scoped(effect),
      );

      const installUrl = Config.string(GITHUB_REPOSITORIES_APP_SLUG_CONFIG).pipe(
        Effect.mapError(notConfigured),
        Effect.map((slug) => `${GITHUB_APPS_BASE}/${slug}/installations/new`),
      );

      return {
        installationFor,
        mintToken,
        revokeToken,
        scopedToken,
        createRepository,
        repositoryExists,
        setRepositoryVariable,
        installUrl,
      };
    }),
    dependencies: [FetchHttpClient.layer],
  },
) {}
