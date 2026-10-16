import type { AppDeployGrant } from "./schemas";
import { opaqueRedisToken } from "@reintersect/effect/services";
import {
  APP_DEPLOY_TOKEN_BYTES,
  APP_DEPLOY_TOKEN_PREFIX,
  APP_DEPLOY_TOKEN_TTL,
  appDeployTokenKey,
} from "./constants";
import { AppDeployGrantJson } from "./schemas";

const appDeployTokens = opaqueRedisToken({
  name: "apps.deploy",
  prefix: APP_DEPLOY_TOKEN_PREFIX,
  bytes: APP_DEPLOY_TOKEN_BYTES,
  keyOf: appDeployTokenKey,
  grantSchema: AppDeployGrantJson,
});

export const isAppDeployToken = appDeployTokens.isToken;

export const issueAppDeployToken = (grant: AppDeployGrant) =>
  appDeployTokens.issue({ grant, lifetime: APP_DEPLOY_TOKEN_TTL });

export const readAppDeployToken = appDeployTokens.read;
