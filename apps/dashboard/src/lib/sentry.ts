import {
  type Breadcrumb,
  type BrowserOptions,
  browserSessionIntegration,
  browserTracingIntegration,
  extraErrorDataIntegration,
  featureFlagsIntegration,
  replayIntegration,
} from "@sentry/sveltekit";
import { Array, Predicate, Record } from "effect";
import hog from "posthog-js";
import { browser } from "$app/environment";
import {
  carriesBearerSecret,
  redactBearerText,
  redactBearerValues,
} from "$lib/analytics/bearerUrls";
import { filterReplayEvent, isKlipyRequest } from "$lib/analytics/klipyTelemetry";
import { API_URL } from "$lib/constants";
import { cowsay } from "$lib/logger";
import { dev } from "$lib/utils";
import { PUBLIC_SENTRY_DSN, PUBLIC_SENTRY_ORG, PUBLIC_SENTRY_PROJECT_ID } from "$env/static/public";

const startsOnBearerPage = browser && carriesBearerSecret(window.location.href);

const replay = startsOnBearerPage
  ? undefined
  : replayIntegration({ beforeAddRecordingEvent: filterReplayEvent });

const bearerRedactionIntegration = {
  // i18n-ignore: Sentry integration identifier, never rendered
  name: "BearerRedaction",
  processEvent: redactBearerValues,
};

const entersBearerPage = ({ category, data }: Breadcrumb) => {
  const to: unknown = data?.to;

  return category === "navigation" && Predicate.isString(to) && carriesBearerSecret(to);
};

const redactBreadcrumb = (breadcrumb: Breadcrumb) => ({
  ...breadcrumb,
  message: breadcrumb.message && redactBearerText(breadcrumb.message),
  data:
    breadcrumb.data &&
    Record.map(breadcrumb.data, (value) =>
      Predicate.isString(value) ? redactBearerText(value) : value,
    ),
});

export const sentryOptions: BrowserOptions = {
  dsn: PUBLIC_SENTRY_DSN,
  beforeSend: (event) => {
    if (
      "message" in event &&
      // (e.message === reintersect ||
      (event.message === cowsay ||
        // e.message?.includes(reintersect) ||
        event.message?.includes(cowsay))
    ) {
      return null;
    }

    if (event.message?.match(/clientID=[A-Za-z0-9]+\s+wsid=[A-Za-z0-9\-_]+/)) {
      event.message = event.message?.replace(/clientID=[A-Za-z0-9]+\s+wsid=[A-Za-z0-9\-_]+/, "");
    }

    if (event.message?.match(/^timestamp=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\s*/))
      event.message = event.message?.replace(
        /^timestamp=\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\s*/,
        "",
      );

    return redactBearerValues(event);
  },
  beforeSendTransaction: redactBearerValues,
  beforeBreadcrumb: (breadcrumb) => {
    if (isKlipyRequest(breadcrumb.data?.url)) return null;

    if (entersBearerPage(breadcrumb)) void replay?.stop();

    return redactBreadcrumb(breadcrumb);
  },

  tracesSampleRate: 0.5,
  tracePropagationTargets: ["localhost", API_URL],
  propagateTraceparent: true,

  integrations: [
    extraErrorDataIntegration(),
    ...Array.fromNullable(replay),
    browserSessionIntegration(),
    browserTracingIntegration({ shouldCreateSpanForRequest: (url) => !isKlipyRequest(url) }),

    featureFlagsIntegration(),
    bearerRedactionIntegration,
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
    // i18n-ignore: Sentry ignoreErrors pattern
    "[Featurebase SDK] Skipping 'identify' action because the same data was sent in the last",
    // i18n-ignore: Sentry ignoreErrors pattern
    "[Featurebase SDK] Error in 'identify' action: Failed to fetch",
    "IDBNotFoundError",
    // i18n-ignore: Sentry ignoreErrors pattern
    "data is undefined",
    // i18n-ignore: Sentry ignoreErrors pattern
    "No error message",
    "%c",
  ],
};
