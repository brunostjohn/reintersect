import { Duration, Schedule } from "effect";

export const APP_RUNTIME_ROOTS = {
  production: "reintersect.app",
  staging: "staging.reintersect.app",
} as const;

export const APP_RUNTIME_NAMESPACES = {
  production: "apps-prod",
  staging: "apps-staging",
} as const;

export const APP_RUNTIME_BUNDLE_BUCKETS = {
  production: "app-bundles",
  staging: "app-bundles-staging",
} as const;

export const APP_RUNTIME_GATEWAY_SERVICES = {
  production: "reintersect-app-gateway-production",
  staging: "reintersect-app-gateway-staging",
} as const;

export const APP_RUNTIME_DISPATCH_SUBDOMAIN = "dispatch";

export const APP_HOSTED_DELIVERY_PATH = "/reintersect";

export const APP_RUNTIME_MAIN_MODULE = "app.mjs";

export const APP_RUNTIME_MODULE_CONTENT_TYPE = "application/javascript+module";

export const APP_RUNTIME_COMPATIBILITY_FLAGS = ["nodejs_compat"] as const;

export const APP_RUNTIME_CLIENT_ID_ENV = "REINTERSECT_APP_CLIENT_ID";

export const APP_RUNTIME_SIGNING_SECRET_ENV = "REINTERSECT_APP_SIGNING_SECRET";

export const APP_RUNTIME_BASE_URL_ENV = "REINTERSECT_BASE_URL";

export const APP_RUNTIME_LOG_ENTRIES_MAX = 500;

export const APP_RUNTIME_LOG_TTL = Duration.days(7);

export const APP_RUNTIME_LOG_KEY_PREFIX = "reintersect:apps:runtime-logs";

export const CLOUDFLARE_API_ORIGIN = "https://api.cloudflare.com/client/v4";

export const CLOUDFLARE_READ_TIMEOUT = Duration.seconds(15);

export const CLOUDFLARE_UPLOAD_TIMEOUT = Duration.seconds(60);

export const CLOUDFLARE_READ_RETRY = Schedule.exponential("250 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);
