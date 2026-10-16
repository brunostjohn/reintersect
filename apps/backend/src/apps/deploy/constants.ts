import { backendUrl } from "@reintersect/effect/utils";
import { Duration, Schedule } from "effect";

export {
  REINTERSECT_APP_GITHUB_BRANCH_REF_PREFIX as GITHUB_BRANCH_REF_PREFIX,
  REINTERSECT_APP_GITHUB_PRODUCTION_EVENTS as GITHUB_PRODUCTION_EVENTS,
  REINTERSECT_APP_GITHUB_PULL_REQUEST_EVENTS as GITHUB_PULL_REQUEST_EVENTS,
  REINTERSECT_APP_GITHUB_PULL_REQUEST_REF_PREFIX as GITHUB_PULL_REQUEST_REF_PREFIX,
  REINTERSECT_APP_GITHUB_TAG_REF_PREFIX as GITHUB_TAG_REF_PREFIX,
} from "@reintersect/api/apps";

export const GITHUB_OIDC_ISSUER = "https://token.actions.githubusercontent.com";

export const GITHUB_OIDC_JWKS_URL = `${GITHUB_OIDC_ISSUER}/.well-known/jwks`;

export const GITHUB_OIDC_AUDIENCE = backendUrl;

export const GITHUB_OIDC_ALGORITHM = "RS256";

export const GITHUB_OIDC_CLOCK_SKEW = Duration.seconds(60);

export const GITHUB_OIDC_JWKS_TTL = Duration.minutes(10);

export const GITHUB_OIDC_JWKS_REFRESH_INTERVAL = Duration.minutes(1);

export const GITHUB_OIDC_JWKS_TIMEOUT = Duration.seconds(5);

export const GITHUB_OIDC_JWKS_RETRY = Schedule.exponential("200 millis").pipe(Schedule.jittered);

export const GITHUB_OIDC_JWKS_RETRY_TIMES = 2;

export const APP_DEPLOY_TOKEN_PREFIX = "reidep_";

export const APP_DEPLOY_TOKEN_BYTES = 32;

export const APP_DEPLOY_TOKEN_TTL = Duration.minutes(15);

export const appDeployTokenKey = (tokenHash: string) =>
  `reintersect:apps:deploy-token:${tokenHash}`;
