export const IS_TEST_ENVIRONMENT = Boolean(process.env.VITEST || process.env.IN_PLAYWRIGHT);
export const IS_LOCAL_DEVELOPMENT = process.env.APP_STAGE === "local-dev";
export const IS_DEPLOYED_ENVIRONMENT = !(IS_TEST_ENVIRONMENT || IS_LOCAL_DEVELOPMENT);
export const SENTRY_ENVIRONMENT =
  (process.env.APP_STAGE ?? process.env.APP_ENV) === "production" ? "production" : "development";
