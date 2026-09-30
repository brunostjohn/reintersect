import type { Config } from "@sveltejs/adapter-vercel";
import { building } from "$app/environment";
import { CI, SHARED_ISR_BYPASS_TOKEN, VERCEL } from "$env/static/private";

const SHARED_ISR_EXPIRATION_SECONDS = 7200;

const SHARED_OG_ISR_EXPIRATION_SECONDS = 2_592_000;

const SHARED_OG_CACHE_CONTROL = "public, max-age=86400";

const MIN_BYPASS_TOKEN_LENGTH = 32;

const HTTP_OK = 200;

const deploymentBuild = building && (CI !== "" || VERCEL !== "");

if (deploymentBuild && SHARED_ISR_BYPASS_TOKEN.length < MIN_BYPASS_TOKEN_LENGTH) {
  throw new Error(
    `SHARED_ISR_BYPASS_TOKEN must be at least ${MIN_BYPASS_TOKEN_LENGTH} characters to build the share app in CI or on Vercel.`,
  );
}

const sharedIsrConfig = (expiration: number) =>
  ({
    isr: {
      expiration,
      bypassToken: SHARED_ISR_BYPASS_TOKEN === "" ? undefined : SHARED_ISR_BYPASS_TOKEN,
      allowQuery: [],
    },
  }) satisfies Config;

export const SHARED_ISR_CONFIG = sharedIsrConfig(SHARED_ISR_EXPIRATION_SECONDS);

export const SHARED_OG_ISR_CONFIG = sharedIsrConfig(SHARED_OG_ISR_EXPIRATION_SECONDS);

export const withOgBrowserCache = (response: Response) => {
  if (response.status !== HTTP_OK) return response;

  const headers = new Headers(response.headers);

  headers.set("cache-control", SHARED_OG_CACHE_CONTROL);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};
