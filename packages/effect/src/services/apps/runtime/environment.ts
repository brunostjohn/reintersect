import type {
  AppRuntimeDispatchRoute,
  AppRuntimeEnvironmentName,
  AppRuntimeSettings,
} from "./types";
import { Config, Effect } from "effect";
import {
  APP_HOSTED_DELIVERY_PATH,
  APP_RUNTIME_BUNDLE_BUCKETS,
  APP_RUNTIME_DISPATCH_SUBDOMAIN,
  APP_RUNTIME_GATEWAY_SERVICES,
  APP_RUNTIME_NAMESPACES,
  APP_RUNTIME_ROOTS,
} from "./constants";

const PRODUCTION_STAGE = "production";

export const appRuntimeSettingsFor = (environment: AppRuntimeEnvironmentName) => {
  const root = APP_RUNTIME_ROOTS[environment];

  return {
    environment,
    root,
    dispatchOrigin: `https://${APP_RUNTIME_DISPATCH_SUBDOMAIN}.${root}`,
    namespace: APP_RUNTIME_NAMESPACES[environment],
    bundleBucket: APP_RUNTIME_BUNDLE_BUCKETS[environment],
    tailConsumer: APP_RUNTIME_GATEWAY_SERVICES[environment],
  } satisfies AppRuntimeSettings;
};

export const appRuntimeSettings = Config.string("APP_STAGE").pipe(
  Config.withDefault(""),
  Effect.map((stage) =>
    appRuntimeSettingsFor(stage === PRODUCTION_STAGE ? "production" : "staging"),
  ),
  Effect.orDie,
);

export const appRuntimeDispatchUrl = (
  settings: AppRuntimeSettings,
  route: AppRuntimeDispatchRoute,
) => {
  const prefix = route.kind === "install" ? `i/${route.installId}` : `p/${route.previewId}`;

  return `${settings.dispatchOrigin}/${prefix}${APP_HOSTED_DELIVERY_PATH}`;
};
