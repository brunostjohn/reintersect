import {
  browserProfilingIntegration,
  browserSessionIntegration,
  browserTracingIntegration,
  captureConsoleIntegration,
  featureFlagsIntegration,
  handleErrorWithSentry,
  init,
  replayIntegration,
} from "@sentry/sveltekit";
import hog from "posthog-js";
import {
  PUBLIC_SENTRY_DSN,
  PUBLIC_SENTRY_ORGANIZATION,
  PUBLIC_SENTRY_PROJECT_ID,
} from "$env/static/public";
import { dev } from "$app/environment";

init({
  dsn: PUBLIC_SENTRY_DSN,

  tracesSampleRate: dev ? 1.0 : 0.5,

  integrations: [
    replayIntegration(),
    browserSessionIntegration(),
    browserTracingIntegration(),
    browserProfilingIntegration(),
    captureConsoleIntegration(),
    featureFlagsIntegration(),
    hog.sentryIntegration({
      organization: PUBLIC_SENTRY_ORGANIZATION,
      projectId: parseInt(PUBLIC_SENTRY_PROJECT_ID, 10),
    }),
  ],
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,

  environment: dev ? "development" : "production",

  release: `reintersect-dashboard@${import.meta.env.VITE_APP_VERSION}`,
});

export const handleError = handleErrorWithSentry();
