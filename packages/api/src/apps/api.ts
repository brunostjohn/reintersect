import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "@effect/platform";
import { ReintersectApiInvalidRequestError } from "#errors/request";
import {
  ReintersectAppDeployTokenSchema,
  ReintersectAppInstallAccessTokenSchema,
  ReintersectAppInstallPathSchema,
  ReintersectAppOAuthTokenPayloadSchema,
  ReintersectAppOAuthTokenSchema,
  ReintersectAppOidcExchangePayloadSchema,
  ReintersectAppPathSchema,
  ReintersectAppUploadVersionPayloadSchema,
  ReintersectAppVersionSchema,
} from "./deploy";
import {
  ReintersectAppDeployTokensExchangeError,
  ReintersectAppEnvListError,
  ReintersectAppEnvRemoveError,
  ReintersectAppEnvSetError,
  ReintersectAppInstallsCreateAccessTokenError,
  ReintersectAppOAuthTokenError,
  ReintersectAppVersionsUploadError,
} from "./deployErrorUnions";
import {
  ReintersectAppEnvListUrlParamsSchema,
  ReintersectAppEnvVarListSchema,
  ReintersectAppEnvVarPathSchema,
  ReintersectAppRemovedEnvVarSchema,
  ReintersectAppSavedEnvVarSchema,
  ReintersectAppSetEnvVarPayloadSchema,
} from "./env";
import { ReintersectAppIconsApi } from "./iconsApi";
import {
  ReintersectAppBlocksGetError,
  ReintersectAppBlocksInsertError,
  ReintersectAppBlocksQueryError,
  ReintersectAppBlocksReplaceStateError,
  ReintersectAppBlocksRevalidateError,
  ReintersectAppBlocksUpdateError,
  ReintersectAppBlocksUpdateWhereError,
  ReintersectAppNotificationsSendError,
  ReintersectAppReferencesPushError,
  ReintersectAppReferencesRevalidateError,
  ReintersectAppRepliesCreateError,
} from "./installErrorUnions";
import { ReintersectAppInvocationsApi } from "./invocations";
import { ReintersectAppMemoriesApi, ReintersectAppSearchObjectsApi } from "./knowledgeApi";
import { ReintersectAppManifestsApi } from "./manifestsApi";
import {
  ReintersectAppBlockPageSchema,
  ReintersectAppBlockPathSchema,
  ReintersectAppBlockSchema,
  ReintersectAppBlocksUpdatedSchema,
  ReintersectAppCreateReplyPayloadSchema,
  ReintersectAppInsertBlockPayloadSchema,
  ReintersectAppPushReferencePayloadSchema,
  ReintersectAppQueryBlocksPayloadSchema,
  ReintersectAppReferencePushResultSchema,
  ReintersectAppReplySchema,
  ReintersectAppRevalidateReferencePayloadSchema,
  ReintersectAppSendNotificationPayloadSchema,
  ReintersectAppUpdateBlockPayloadSchema,
  ReintersectAppUpdateBlocksWherePayloadSchema,
} from "./push";
import {
  ReintersectAppBlockMiddleware,
  ReintersectAppClientMiddleware,
  ReintersectAppDeveloperMiddleware,
  ReintersectAppInstallMiddleware,
} from "./server";
import { ReintersectAppStreamsApi } from "./streams";
import {
  ReintersectAppCheckApi,
  ReintersectAppDevAppsApi,
  ReintersectAppLogsApi,
  ReintersectCliApi,
} from "./toolingApi";

export const ReintersectAppBlocksApi = HttpApiGroup.make("blocks")
  .add(
    HttpApiEndpoint.post("insert", "/v0/blocks")
      .setPayload(ReintersectAppInsertBlockPayloadSchema)
      .addSuccess(ReintersectAppBlockSchema)
      .addError(ReintersectAppBlocksInsertError)
      .middleware(ReintersectAppInstallMiddleware),
  )
  .add(
    HttpApiEndpoint.post("query", "/v0/blocks/query")
      .setPayload(ReintersectAppQueryBlocksPayloadSchema)
      .addSuccess(ReintersectAppBlockPageSchema)
      .addError(ReintersectAppBlocksQueryError)
      .middleware(ReintersectAppInstallMiddleware),
  )
  .add(
    HttpApiEndpoint.patch("updateWhere", "/v0/blocks")
      .setPayload(ReintersectAppUpdateBlocksWherePayloadSchema)
      .addSuccess(ReintersectAppBlocksUpdatedSchema)
      .addError(ReintersectAppBlocksUpdateWhereError)
      .middleware(ReintersectAppInstallMiddleware),
  )
  .add(
    HttpApiEndpoint.get("get", "/v0/blocks/:blockId")
      .setPath(ReintersectAppBlockPathSchema)
      .addSuccess(ReintersectAppBlockSchema)
      .addError(ReintersectAppBlocksGetError)
      .middleware(ReintersectAppBlockMiddleware),
  )
  .add(
    HttpApiEndpoint.patch("update", "/v0/blocks/:blockId")
      .setPath(ReintersectAppBlockPathSchema)
      .setPayload(ReintersectAppUpdateBlockPayloadSchema)
      .addSuccess(ReintersectAppBlockSchema)
      .addError(ReintersectAppBlocksUpdateError)
      .middleware(ReintersectAppBlockMiddleware),
  )
  .add(
    HttpApiEndpoint.put("replaceState", "/v0/blocks/:blockId/state")
      .setPath(ReintersectAppBlockPathSchema)
      .setPayload(ReintersectAppUpdateBlockPayloadSchema)
      .addSuccess(ReintersectAppBlockSchema)
      .addError(ReintersectAppBlocksReplaceStateError)
      .middleware(ReintersectAppBlockMiddleware),
  )
  .add(
    HttpApiEndpoint.post("revalidate", "/v0/blocks/:blockId/revalidate")
      .setPath(ReintersectAppBlockPathSchema)
      .addSuccess(HttpApiSchema.Accepted)
      .addError(ReintersectAppBlocksRevalidateError)
      .middleware(ReintersectAppBlockMiddleware),
  );

export const ReintersectAppReferencesApi = HttpApiGroup.make("references")
  .add(
    HttpApiEndpoint.put("push", "/v0/references")
      .setPayload(ReintersectAppPushReferencePayloadSchema)
      .addSuccess(ReintersectAppReferencePushResultSchema)
      .addError(ReintersectAppReferencesPushError)
      .middleware(ReintersectAppInstallMiddleware),
  )
  .add(
    HttpApiEndpoint.post("revalidate", "/v0/references/revalidate")
      .setPayload(ReintersectAppRevalidateReferencePayloadSchema)
      .addSuccess(HttpApiSchema.Accepted)
      .addError(ReintersectAppReferencesRevalidateError)
      .middleware(ReintersectAppInstallMiddleware),
  );

export const ReintersectAppNotificationsApi = HttpApiGroup.make("notifications").add(
  HttpApiEndpoint.post("send", "/v0/notifications")
    .setPayload(ReintersectAppSendNotificationPayloadSchema)
    .addSuccess(HttpApiSchema.Accepted)
    .addError(ReintersectAppNotificationsSendError)
    .middleware(ReintersectAppInstallMiddleware),
);

export const ReintersectAppRepliesApi = HttpApiGroup.make("replies").add(
  HttpApiEndpoint.post("create", "/v0/replies")
    .setPayload(ReintersectAppCreateReplyPayloadSchema)
    .addSuccess(ReintersectAppReplySchema)
    .addError(ReintersectAppRepliesCreateError)
    .middleware(ReintersectAppInstallMiddleware),
);

export const ReintersectAppOAuthApi = HttpApiGroup.make("oauth").add(
  HttpApiEndpoint.post("token", "/v0/apps/oauth/token")
    .setPayload(ReintersectAppOAuthTokenPayloadSchema)
    .addSuccess(ReintersectAppOAuthTokenSchema)
    .addError(ReintersectAppOAuthTokenError),
);

export const ReintersectAppInstallsApi = HttpApiGroup.make("installs").add(
  HttpApiEndpoint.post("createAccessToken", "/v0/apps/installs/:installId/access-tokens")
    .setPath(ReintersectAppInstallPathSchema)
    .addSuccess(ReintersectAppInstallAccessTokenSchema)
    .addError(ReintersectAppInstallsCreateAccessTokenError)
    .middleware(ReintersectAppClientMiddleware),
);

export const ReintersectAppDeployTokensApi = HttpApiGroup.make("deployTokens").add(
  HttpApiEndpoint.post("exchangeOidc", "/v0/apps/deploy-tokens/oidc")
    .setPayload(ReintersectAppOidcExchangePayloadSchema)
    .addSuccess(ReintersectAppDeployTokenSchema)
    .addError(ReintersectAppDeployTokensExchangeError),
);

export const ReintersectAppVersionsApi = HttpApiGroup.make("versions").add(
  HttpApiEndpoint.post("upload", "/v0/apps/:appId/versions")
    .setPath(ReintersectAppPathSchema)
    .setPayload(ReintersectAppUploadVersionPayloadSchema)
    .addSuccess(ReintersectAppVersionSchema)
    .addError(ReintersectAppVersionsUploadError)
    .middleware(ReintersectAppDeveloperMiddleware),
);

export const ReintersectAppEnvApi = HttpApiGroup.make("env")
  .add(
    HttpApiEndpoint.get("list", "/v0/apps/:appId/env")
      .setPath(ReintersectAppPathSchema)
      .setUrlParams(ReintersectAppEnvListUrlParamsSchema)
      .addSuccess(ReintersectAppEnvVarListSchema)
      .addError(ReintersectAppEnvListError)
      .middleware(ReintersectAppDeveloperMiddleware),
  )
  .add(
    HttpApiEndpoint.put("set", "/v0/apps/:appId/env/:target/:key")
      .setPath(ReintersectAppEnvVarPathSchema)
      .setPayload(ReintersectAppSetEnvVarPayloadSchema)
      .addSuccess(ReintersectAppSavedEnvVarSchema)
      .addError(ReintersectAppEnvSetError)
      .middleware(ReintersectAppDeveloperMiddleware),
  )
  .add(
    HttpApiEndpoint.del("remove", "/v0/apps/:appId/env/:target/:key")
      .setPath(ReintersectAppEnvVarPathSchema)
      .addSuccess(ReintersectAppRemovedEnvVarSchema)
      .addError(ReintersectAppEnvRemoveError)
      .middleware(ReintersectAppDeveloperMiddleware),
  );

export const ReintersectAppApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppBlocksApi)
  .add(ReintersectAppReferencesApi)
  .add(ReintersectAppNotificationsApi)
  .add(ReintersectAppRepliesApi)
  .add(ReintersectAppInvocationsApi)
  .add(ReintersectAppSearchObjectsApi)
  .add(ReintersectAppMemoriesApi)
  .add(ReintersectAppStreamsApi)
  .add(ReintersectAppOAuthApi)
  .add(ReintersectAppInstallsApi)
  .add(ReintersectAppDeployTokensApi)
  .add(ReintersectAppManifestsApi)
  .add(ReintersectAppVersionsApi)
  .add(ReintersectAppIconsApi)
  .add(ReintersectAppEnvApi)
  .add(ReintersectAppDevAppsApi)
  .add(ReintersectAppLogsApi)
  .add(ReintersectAppCheckApi)
  .add(ReintersectCliApi)
  .addError(ReintersectApiInvalidRequestError);
