import type { RepositoryCredentialOptions } from "./githubCodingTypes";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { githubAppJwt } from "@reintersect/effect/services/githubApp";
import { Effect, Redacted, Schema } from "effect";
import { CodingGithubUnavailableError } from "#ai/tools/coding/errors";
import { executeJson, GITHUB_API_BASE, githubFailure, headers } from "./githubCodingRequests";

const PUSH_CREDENTIAL_OPERATION = "issue a credential for this push";
const READ_CREDENTIAL_OPERATION = "issue a read-only credential for this repository";
const REVOKE_OPERATION = "revoke the credential for this repository";

const InstallationTokenSchema = Schema.Struct({ token: Schema.String });

interface MintRepositoryTokenOptions extends RepositoryCredentialOptions {
  readonly permissions: Readonly<Record<string, "read" | "write">>;
  readonly operation: string;
}

const mintRepositoryToken = Effect.fn("githubCoding.mintRepositoryToken")(function* (
  options: MintRepositoryTokenOptions,
) {
  const client = yield* HttpClient.HttpClient;

  const jwt = yield* githubAppJwt.pipe(
    Effect.catchTag(
      "IntegrationAdapterError",
      () =>
        new CodingGithubUnavailableError({
          operation: options.operation,
          message: "The Reintersect GitHub App isn't configured to issue repository credentials.",
        }),
    ),
  );
  const minted = yield* executeJson({
    client,
    request: HttpClientRequest.post(
      `${GITHUB_API_BASE}/app/installations/${encodeURIComponent(options.installationId)}/access_tokens`,
    ).pipe(
      HttpClientRequest.setHeaders(headers(jwt)),
      HttpClientRequest.bodyUnsafeJson({
        permissions: options.permissions,
        repository_ids: [Number(options.repositoryId)],
      }),
    ),
    schema: InstallationTokenSchema,
    operation: options.operation,
  });

  return { token: Redacted.make(minted.token) };
});

interface PushCredentialOptions extends RepositoryCredentialOptions {
  readonly workflows: boolean;
}

export const pushCredential = Effect.fn("githubCoding.pushCredential")(function* (
  options: PushCredentialOptions,
) {
  yield* Effect.annotateCurrentSpan({
    "github.repository_id": options.repositoryId,
    "github.push.workflows": options.workflows,
  });

  return yield* mintRepositoryToken({
    installationId: options.installationId,
    repositoryId: options.repositoryId,
    permissions: options.workflows
      ? { contents: "write", workflows: "write" }
      : { contents: "write" },
    operation: PUSH_CREDENTIAL_OPERATION,
  });
});

export const readCredential = Effect.fn("githubCoding.readCredential")(function* (
  options: RepositoryCredentialOptions,
) {
  yield* Effect.annotateCurrentSpan({ "github.repository_id": options.repositoryId });

  return yield* mintRepositoryToken({
    ...options,
    permissions: { contents: "read" },
    operation: READ_CREDENTIAL_OPERATION,
  });
});

export const revokeCredential = Effect.fn("githubCoding.revokeCredential")(function* (
  token: Redacted.Redacted<string>,
) {
  const client = yield* HttpClient.HttpClient;

  yield* client
    .execute(
      HttpClientRequest.del(`${GITHUB_API_BASE}/installation/token`).pipe(
        HttpClientRequest.setHeaders(headers(Redacted.value(token))),
      ),
    )
    .pipe(
      Effect.andThen(HttpClientResponse.filterStatusOk),
      Effect.asVoid,
      githubFailure(REVOKE_OPERATION),
    );
});
