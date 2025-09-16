import type { App } from "@reintersect/backend";
import { edenTreatySvelteQuery } from "@ap0nia/eden-svelte-query";
import { edenTreatyTanstackQuery } from "@ap0nia/eden-tanstack-query";
import type { EdenTreatyInferInput, EdenTreatyInferOutput } from "@ap0nia/eden";
import { treaty } from "@elysiajs/eden";
import SuperJSON from "superjson";
import { API_URL } from "./constants";
import { dev } from "$app/environment";

export const eden = edenTreatySvelteQuery<App>(API_URL, {
  abortOnUnmount: true,
});

export const queries = edenTreatyTanstackQuery<App>(API_URL, {
  abortOnUnmount: true,
});

export const edenRaw = treaty<App>(API_URL, {
  fetcher: async (url, options) => {
    try {
      if (options && options?.body) {
        // Check if body is FormData (includes File objects)
        if (options.body instanceof FormData) {
          // Don't process FormData as it isn't stringifiable
        } else {
          // Only process JSON bodies
          const bodyRead = JSON.parse(options.body as string);
          options.body = SuperJSON.stringify(bodyRead);
        }
      }
    } catch (error) {
      if (dev) console.warn("Failed to stringify body", error);
    }

    if (options) {
      options.credentials = "include";
    }

    return fetch(url, options);
  },
  onResponse: async (response) => {
    const text = await response.text();
    return SuperJSON.parse(text);
  },
});

export type InferInput = EdenTreatyInferInput<App>;
export type InferOutput = EdenTreatyInferOutput<App>;
