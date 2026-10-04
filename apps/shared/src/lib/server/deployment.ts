import { rootSubdomainFor } from "@reintersect/effect/clientUtils";
import { Config } from "effect";
import { building, dev } from "$app/environment";
import { resolveDashboardOrigin } from "$lib/serviceOrigins";
import { apolloOriginFor } from "#apollo-origin";
import { APP_DEPLOYMENT_ENV, CI, VERCEL } from "$env/static/private";

const LOCAL_BACKEND_PORT = "3000";

const LOCAL_SHARED_ORIGIN = "http://localhost:5178";

const deploymentBuild = building && (CI !== "" || VERCEL !== "");

if (deploymentBuild && APP_DEPLOYMENT_ENV === "") {
  throw new Error(
    "APP_DEPLOYMENT_ENV must be set to build the share app in CI or on Vercel. It fixes the backend origin in the CSP and in the browser bundle.",
  );
}

const loopbackBackendUrl = (port: string) => `http://127.0.0.1:${port}`;

const deployedOrigin = (resource: "api" | "shared") =>
  Config.map(Config.string("APP_DEPLOYMENT_ENV"), (stage) => rootSubdomainFor(resource, stage));

const withLocalDefault = (config: Config.Config<string>, fallback: string) =>
  dev ? Config.withDefault(config, fallback) : config;

export const sharedBackendUrl = withLocalDefault(
  Config.string("STACK_BACKEND_PORT").pipe(
    Config.map(loopbackBackendUrl),
    Config.orElse(() => deployedOrigin("api")),
  ),
  loopbackBackendUrl(LOCAL_BACKEND_PORT),
);

export const sharedOrigin = withLocalDefault(
  Config.string("STACK_SHARED_URL").pipe(Config.orElse(() => deployedOrigin("shared"))),
  LOCAL_SHARED_ORIGIN,
);

export const sharedApolloOrigin = withLocalDefault(
  Config.nonEmptyString("APOLLO_ORIGIN").pipe(
    Config.orElse(() => Config.map(Config.string("APP_DEPLOYMENT_ENV"), apolloOriginFor)),
  ),
  apolloOriginFor(""),
);

export const sharedDashboardOrigin = Config.string("STACK_DASHBOARD_URL").pipe(
  Config.withDefault(""),
  Config.map((stackDashboardUrl) =>
    resolveDashboardOrigin({ deploymentEnvironment: APP_DEPLOYMENT_ENV, stackDashboardUrl }),
  ),
);
