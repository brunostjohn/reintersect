import { HttpApi, HttpApiBuilder, HttpLayerRouter } from "@effect/platform";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppBlocksApi,
  ReintersectAppCheckApi,
  ReintersectAppDeployTokensApi,
  ReintersectAppDevAppsApi,
  ReintersectAppEnvApi,
  ReintersectAppIconsApi,
  ReintersectAppInstallsApi,
  ReintersectAppInvocationsApi,
  ReintersectAppLogsApi,
  ReintersectAppManifestsApi,
  ReintersectAppMemoriesApi,
  ReintersectAppNotificationsApi,
  ReintersectAppOAuthApi,
  ReintersectAppReferencesApi,
  ReintersectAppRepliesApi,
  ReintersectAppSearchObjectsApi,
  ReintersectAppStreamsApi,
  ReintersectAppVersionsApi,
  ReintersectCliApi,
} from "@reintersect/api/apps";
import { AppTokenIssuer, AppWebhookSigner } from "@reintersect/effect/services";
import { Layer } from "effect";
import { ReintersectAppDeployTokensApiLive } from "#apps/deploy/deployTokensApi";
import { GithubOidcVerifier } from "#apps/deploy/githubOidc";
import { ReintersectAppVersionsApiLive } from "#apps/deploy/versionsApi";
import { ReintersectAppClientMiddlewareLive } from "#apps/install/client";
import { ReintersectAppInstallsApiLive } from "#apps/install/installsApi";
import { ReintersectAppOAuthApiLive } from "#apps/install/oauthApi";
import { ReintersectAppDevAppsApiLive } from "#apps/registry/devAppsApi";
import { ReintersectAppDeveloperMiddlewareLive } from "#apps/registry/developerMiddleware";
import { ReintersectAppEnvApiLive } from "#apps/registry/envApi";
import { ReintersectAppIconsApiLive } from "#apps/registry/iconsApi";
import { ReintersectAppLogsApiLive } from "#apps/registry/logsApi";
import { ReintersectAppManifestsApiLive } from "#apps/registry/manifestsApi";
import { ReintersectAppCheckApiLive } from "#apps/tooling/checkApi";
import { ReintersectCliApiLive } from "#cli/deviceApi";
import { ReintersectAppStreamsApiLive } from "#public/apps/streamEvents";
import {
  ReintersectAppBlockMiddlewareLive,
  ReintersectAppInstallMiddlewareLive,
} from "#public/auth/appPrincipal";
import {
  handleReintersectApiDecodeError,
  ReintersectApiRequestMiddlewareLive,
} from "#public/request";
import { ReintersectAppRepliesApiLive } from "#routes/public/appReplies";
import { ReintersectAppBlocksApiLive } from "#routes/public/blocks";
import { ReintersectAppInvocationsApiLive } from "#routes/public/invocations";
import { ReintersectAppMemoriesApiLive } from "#routes/public/memories";
import { ReintersectAppNotificationsApiLive } from "#routes/public/notifications";
import { ReintersectAppReferencesApiLive } from "#routes/public/references";
import { ReintersectAppSearchObjectsApiLive } from "#routes/public/searchObjects";

const ReintersectAppRoutesApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppBlocksApi)
  .add(ReintersectAppReferencesApi)
  .add(ReintersectAppNotificationsApi)
  .add(ReintersectAppRepliesApi)
  .add(ReintersectAppInvocationsApi)
  .add(ReintersectAppSearchObjectsApi)
  .add(ReintersectAppMemoriesApi)
  .add(ReintersectAppStreamsApi)
  .add(ReintersectAppManifestsApi)
  .add(ReintersectAppOAuthApi)
  .add(ReintersectAppInstallsApi)
  .add(ReintersectAppDeployTokensApi)
  .add(ReintersectAppVersionsApi)
  .add(ReintersectAppIconsApi)
  .add(ReintersectAppEnvApi)
  .add(ReintersectAppDevAppsApi)
  .add(ReintersectAppLogsApi)
  .add(ReintersectAppCheckApi)
  .add(ReintersectCliApi)
  .addError(ReintersectApiInvalidRequestError);

const ReintersectAppGroupsLive = Layer.mergeAll(
  ReintersectAppBlocksApiLive,
  ReintersectAppReferencesApiLive,
  ReintersectAppNotificationsApiLive,
  ReintersectAppRepliesApiLive,
  ReintersectAppInvocationsApiLive,
  ReintersectAppSearchObjectsApiLive,
  ReintersectAppMemoriesApiLive,
  ReintersectAppStreamsApiLive,
  ReintersectAppManifestsApiLive,
  ReintersectAppOAuthApiLive,
  ReintersectAppInstallsApiLive,
  ReintersectAppDeployTokensApiLive,
  ReintersectAppVersionsApiLive,
  ReintersectAppIconsApiLive,
  ReintersectAppEnvApiLive,
  ReintersectAppDevAppsApiLive,
  ReintersectAppLogsApiLive,
  ReintersectAppCheckApiLive,
  ReintersectCliApiLive,
);

const ReintersectAppMiddlewareLive = Layer.mergeAll(
  ReintersectAppInstallMiddlewareLive,
  ReintersectAppBlockMiddlewareLive,
  ReintersectAppDeveloperMiddlewareLive,
  ReintersectAppClientMiddlewareLive,
  HttpApiBuilder.middleware(ReintersectAppRoutesApi, handleReintersectApiDecodeError),
);

export const ReintersectAppApiRoutes = HttpLayerRouter.addHttpApi(ReintersectAppRoutesApi).pipe(
  Layer.provide(ReintersectAppGroupsLive),
  Layer.provide(GithubOidcVerifier.Default),
  Layer.provide(ReintersectAppMiddlewareLive),
  Layer.provide(ReintersectApiRequestMiddlewareLive),
  Layer.provide(AppTokenIssuer.Default),
  Layer.provide(AppWebhookSigner.Default),
  Layer.fresh,
);
