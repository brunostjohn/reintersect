import {
  browserProfilingIntegration,
  browserSessionIntegration,
  browserTracingIntegration,
  captureConsoleIntegration,
  featureFlagsIntegration,
  handleErrorWithSentry,
  extraErrorDataIntegration,
  init,
  replayIntegration,
} from "@sentry/sveltekit";
import hog from "posthog-js";
import { PUBLIC_SENTRY_DSN, PUBLIC_SENTRY_ORG, PUBLIC_SENTRY_PROJECT_ID } from "$env/static/public";
import { dev } from "$app/environment";
import { API_URL } from "$lib/constants";
import { cowsay, reintersect } from "./routes/logger";

init({
  dsn: PUBLIC_SENTRY_DSN,
  beforeSend: dev
    ? // eslint-disable-next-line @typescript-eslint/no-unused-vars
      (e, h) =>
        // eslint-disable-next-line no-console
        // console.log("sentry::beforeSend", e, h);
        null
    : undefined,

  tracesSampleRate: dev ? 1.0 : 0.5,

  integrations: [
    extraErrorDataIntegration(),
    replayIntegration(),
    browserSessionIntegration(),
    browserTracingIntegration(),
    browserProfilingIntegration(),
    captureConsoleIntegration(),
    featureFlagsIntegration(),
    hog.sentryIntegration({
      organization: PUBLIC_SENTRY_ORG,
      projectId: parseInt(PUBLIC_SENTRY_PROJECT_ID, 10),
    }),
  ],
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,

  environment: dev ? "development" : "production",

  release: import.meta.env.VITE_APP_VERSION,

  tunnel: `${API_URL}/envelope`,

  ignoreErrors: [/\[Featurebase SDK\] Initializing SDK!/, reintersect, cowsay],
});

export const handleError = handleErrorWithSentry();
