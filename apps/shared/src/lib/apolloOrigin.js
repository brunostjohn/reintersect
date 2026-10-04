const PRODUCTION_APOLLO_ORIGIN = "https://apollo.cdn.reintersect.com";

const LOCAL_APOLLO_STAGE = "local-dev";

/** @param {string} stage */
const internalStage = (stage) => (stage === "" ? LOCAL_APOLLO_STAGE : stage);

/** @param {string} stage */
export const apolloOriginFor = (stage) =>
  stage === "production"
    ? PRODUCTION_APOLLO_ORIGIN
    : `https://${internalStage(stage)}.apollo.cdn-internal.corp.reintersect.com`;

/**
 * @typedef {object} ApolloOriginEnv
 * @property {string | undefined} apolloOrigin
 * @property {string | undefined} deploymentEnvironment
 */

/** @param {ApolloOriginEnv} env */
export const resolveApolloOrigin = ({ apolloOrigin, deploymentEnvironment }) =>
  apolloOrigin || apolloOriginFor(deploymentEnvironment ?? "");
