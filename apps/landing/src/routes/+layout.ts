import { injectAnalytics } from "@vercel/analytics/sveltekit";
import { injectSpeedInsights } from "@vercel/speed-insights/sveltekit";
import { dev } from "$lib/utils";

if (!dev) {
  injectSpeedInsights();
}
injectAnalytics({ mode: dev ? "development" : "production" });
