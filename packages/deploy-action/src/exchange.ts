import type { DeployTarget } from "./types";
import { HttpApi, HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { ReintersectAppDeployTokensApi } from "@reintersect/api/apps";
import { Effect, Redacted, Schedule } from "effect";
import {
  DeployTokenExchangeFailedError,
  OidcTokenRejectedError,
  PreviewOnlyDeployError,
  RepositoryUntrustedError,
} from "./errors";
import { ActionToolkit } from "./services";

const USER_AGENT = "reintersect-deploy-action";

const TRANSIENT_RETRIES = 2;

const TRANSIENT_BACKOFF = Schedule.exponential("500 millis").pipe(Schedule.jittered);

const DeployTokensApi = HttpApi.make("reintersectDeployAction").add(ReintersectAppDeployTokensApi);

export interface IssueDeployTokenOptions {
  readonly appId: string;
  readonly baseUrl: string;
  readonly target: DeployTarget;
}

export const issueDeployToken = Effect.fn("deployAction.issueDeployToken")(function* ({
  appId,
  baseUrl,
  target,
}: IssueDeployTokenOptions) {
  const toolkit = yield* ActionToolkit;

  const idToken = yield* toolkit.idToken(baseUrl);

  yield* toolkit.setSecret(idToken);

  const exchangeFailed = ({ message }: { readonly message: string }) =>
    Effect.fail(new DeployTokenExchangeFailedError({ baseUrl, detail: message }));
  const client = yield* HttpApiClient.make(DeployTokensApi, {
    baseUrl,
    transformClient: (http) =>
      http.pipe(
        HttpClient.mapRequest(HttpClientRequest.setHeader("user-agent", USER_AGENT)),
        HttpClient.retryTransient({ schedule: TRANSIENT_BACKOFF, times: TRANSIENT_RETRIES }),
      ),
  });
  const issued = yield* client.deployTokens
    .exchangeOidc({ payload: { appId, token: idToken } })
    .pipe(
      Effect.catchTags({
        ReintersectAppOidcUntrustedError: ({ repository }) =>
          Effect.fail(new RepositoryUntrustedError({ appId, repository })),
        ReintersectAppOidcTokenInvalidError: ({ message }) =>
          Effect.fail(new OidcTokenRejectedError({ detail: message })),
        ReintersectAppNotFoundError: exchangeFailed,
        ReintersectApiInvalidRequestError: exchangeFailed,
        ReintersectApiRateLimitExceededError: exchangeFailed,
        ReintersectApiInternalServerError: exchangeFailed,
        ReintersectApiServiceUnavailableError: exchangeFailed,
        ReintersectApiUnknownError: exchangeFailed,
        RequestError: exchangeFailed,
        ResponseError: exchangeFailed,
        ParseError: exchangeFailed,
        HttpApiDecodeError: exchangeFailed,
      }),
    );

  yield* toolkit.setSecret(issued.deployToken);

  if (target === "production" && issued.previewOnly) return yield* new PreviewOnlyDeployError();

  return Redacted.make(issued.deployToken);
});
