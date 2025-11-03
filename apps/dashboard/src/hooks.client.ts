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
import { cowsay } from "$lib/logger";

if (!dev) {
  init({
    dsn: PUBLIC_SENTRY_DSN,
    beforeSend: (e) => {
      if (
        "message" in e &&
        // (e.message === reintersect ||
        (e.message === cowsay ||
          // e.message?.includes(reintersect) ||
          e.message?.includes(cowsay))
      ) {
        return null;
      }
      return e;
    },

    tracesSampleRate: dev ? 1.0 : 0.5,
    tracePropagationTargets: [
      "localhost",
      /^https:\/\/api\.reintersect\.com/,
      "https://api.reintersect.com",
    ],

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

    environment:
      dev || import.meta.env.APP_DEPLOYMENT_ENV !== "production" ? "development" : "production",

    release: import.meta.env.VITE_APP_VERSION,

    tunnel: `${API_URL}/envelope`,

    ignoreErrors: [
      cowsay,
      /\[Featurebase SDK\] Initializing SDK!/,
      /\[Intercom\] Launcher is disabled in settings or current page does not match display conditions/,
      "[Featurebase SDK] Skipping 'identify' action because the same data was sent in the last",
      "[Featurebase SDK] Error in 'identify' action: Failed to fetch",
      "IDBNotFoundError",
      "data is undefined",
      "No error message",
      "%c",
    ],
  });
}

export const handleError = handleErrorWithSentry();
