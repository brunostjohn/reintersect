import { injectAnalytics } from "@vercel/analytics/sveltekit";
import { injectSpeedInsights } from "@vercel/speed-insights/sveltekit";
import { browser, dev } from "$app/environment";
import { startAnalytics } from "$lib/analytics";
import {
  PUBLIC_APP_ENV,
  PUBLIC_POSTHOG_API_TOKEN,
  PUBLIC_POSTHOG_DEV_API_TOKEN,
} from "$env/static/public";

if (!dev) {
  injectSpeedInsights();
}
injectAnalytics({ mode: dev ? "development" : "production" });

// biome-ignore lint/suspicious/useAwait: there's no need for async here
export const load = async () => {
  if (browser) {
    startAnalytics({
      token:
        PUBLIC_APP_ENV === "production" ? PUBLIC_POSTHOG_API_TOKEN : PUBLIC_POSTHOG_DEV_API_TOKEN,
      apiHost: "https://n.reintersect.com",
      uiHost: "https://eu.posthog.com",
      defaults: "2026-01-30",
    });
  }

  return;
};
