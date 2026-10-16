import { Duration } from "effect";

export const CLI_NAME = "reintersect";

export const DOCS_BASE_URL = "https://developers.reintersect.com";

export const docsPage = (page: string) => `${DOCS_BASE_URL}/${page}`;

export const STAGING_RUNTIME_ROOT = "staging.reintersect.app";

export const REINTERSECT_COMPATIBILITY_DATE = "2026-10-01";

export const REINTERSECT_COMPATIBILITY_FLAGS = ["nodejs_compat"] as const;

export const WORKERD_CONDITIONS = ["workerd", "worker", "browser"] as const;

export const WORKERD_BUNDLE_FILE = "app.mjs";

export const NODE_BUNDLE_FILE = "server.mjs";

export const STATE_DIRECTORY = ".reintersect";

export const STATE_GITIGNORE_FILE = ".gitignore";

export const STATE_GITIGNORE = "*\n";

export const BUILD_DIRECTORY = ".reintersect/build";

export const DEV_DIRECTORY = ".reintersect/dev";

export const DEV_STATE_FILE = "session.json";

export const DEV_VARS_FILE = ".dev.vars";

export const APP_ENTRY_CANDIDATES = [
  "src/app.ts",
  "src/app.tsx",
  "src/app.js",
  "app.ts",
  "app.tsx",
  "app.js",
] as const;

export const CREDENTIALS_DIRECTORY = "reintersect";

export const CREDENTIALS_FILE = "credentials.json";

export const CREDENTIALS_FILE_MODE = 0o600;

export const CREDENTIALS_DIRECTORY_MODE = 0o700;

export const DEPLOY_TOKEN_PREFIX = "reidep_";

export const LOGIN_POLL_JITTER = { min: 1, max: 1.2 } as const;

export const LOGS_PAGE_SIZE = 50;

export const LOGS_FOLLOW_INTERVAL = Duration.seconds(2);

export const RELAY_OPEN_TIMEOUT = Duration.seconds(10);

export const RELAY_RECONNECT_BASE = Duration.millis(500);

export const RELAY_RECONNECT_MAX = Duration.seconds(30);

export const RELAY_RECONNECT_ATTEMPTS = 20;

export const BASE_URL_VARIABLE = "REINTERSECT_BASE_URL";
