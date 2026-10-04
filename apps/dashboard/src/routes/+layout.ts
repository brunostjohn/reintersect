import type { LayoutLoad } from "./$types";
import { injectAnalytics } from "@vercel/analytics/sveltekit";
import { injectSpeedInsights } from "@vercel/speed-insights/sveltekit";
import { dev } from "$app/environment";
import { redactBearerText } from "$lib/analytics/bearerUrls";

const withRedactedUrl = <E extends { url: string }>(event: E) => ({
  ...event,
  url: redactBearerText(event.url),
});

if (!dev) {
  injectSpeedInsights({ beforeSend: withRedactedUrl });
}

injectAnalytics({ mode: dev ? "development" : "production", beforeSend: withRedactedUrl });

export const load: LayoutLoad = async () => {
  // return { client, queryClient, eden: edenUtils };
};

export const ssr = false;
export const csr = true;
