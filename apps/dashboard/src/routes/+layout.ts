import { httpBatchLink, loggerLink } from "@ap0nia/eden-svelte-query";
import { QueryClient } from "@tanstack/svelte-query";
import SuperJSON from "superjson";

import { captureException } from "@sentry/sveltekit";
import { browser, dev } from "$app/environment";
import { eden } from "$lib";

import type { LayoutLoad } from "./$types";

export const load: LayoutLoad = async (event) => {
  // return { client, queryClient, eden: edenUtils };
};

export const ssr = false;
export const csr = true;
