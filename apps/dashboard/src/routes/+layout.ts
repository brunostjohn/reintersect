import { httpBatchLink, loggerLink } from "@ap0nia/eden-svelte-query";
import { QueryClient } from "@tanstack/svelte-query";
import SuperJSON from "superjson";

import { captureException } from "@sentry/sveltekit";
import { browser, dev } from "$app/environment";
import { eden } from "$lib";

import type { LayoutLoad } from "./$types";

export const load: LayoutLoad = async (event) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        enabled: browser,
        refetchOnMount: false,
      },
    },
  });

  const client = eden.createClient({
    links: [
      loggerLink({
        enabled: (opts) => {
          if (dev && typeof window !== "undefined") {
            return true;
          }

          if (opts.direction === "down" && opts.result instanceof Error) {
            captureException(opts.result);
            return true;
          }

          return false;
        },
      }),
      httpBatchLink({
        endpoint: "/batch",
        transformer: SuperJSON,
        fetcher: (url, options) => event.fetch(url, { ...options, credentials: "include" }),
      }),
    ],
  });

  const edenUtils = eden.createUtils({ client, queryClient });

  return { client, queryClient, eden: edenUtils };
};

export const ssr = false;
export const csr = true;
