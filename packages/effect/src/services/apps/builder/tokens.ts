import { opaqueRedisToken } from "#services/apps/signing/opaqueRedisToken";
import { APP_BUILDER_TOKEN_BYTES, APP_BUILDER_TOKEN_PREFIX, appBuilderTokenKey } from "./constants";
import { AppBuilderGrantJson } from "./schemas";

const appBuilderTokens = opaqueRedisToken({
  name: "apps.builder",
  prefix: APP_BUILDER_TOKEN_PREFIX,
  bytes: APP_BUILDER_TOKEN_BYTES,
  keyOf: appBuilderTokenKey,
  grantSchema: AppBuilderGrantJson,
});

export const isAppBuilderToken = appBuilderTokens.isToken;

export const issueAppBuilderToken = appBuilderTokens.issue;

export const readAppBuilderToken = appBuilderTokens.read;

export const revokeAppBuilderToken = appBuilderTokens.revoke;
