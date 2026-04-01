import type { LayoutLoad } from "./$types";
import { injectAnalytics } from "@vercel/analytics/sveltekit";
import { injectSpeedInsights } from "@vercel/speed-insights/sveltekit";
import { dev } from "$app/environment";

if (!dev) {
  injectSpeedInsights();
}

injectAnalytics({ mode: dev ? "development" : "production" });

export const load: LayoutLoad = async () => {
  // return { client, queryClient, eden: edenUtils };
};

export const ssr = false;
export const csr = true;
