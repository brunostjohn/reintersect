import type { App } from "@reintersect/backend";
import {
  createEdenTreatySvelteQuery,
  type InferTreatyQueryInput,
  type InferTreatyQueryOutput,
} from "@ap0nia/eden-svelte-query";
import { treaty } from "@elysiajs/eden";
import SuperJSON from "superjson";
import { API_URL } from "./constants";

export const eden = createEdenTreatySvelteQuery<App>({
  domain: API_URL,
  abortOnUnmount: true,
});
export const edenMutate = treaty<App>(API_URL, {
  fetcher: async (url, options) => {
    if (options && options?.body) {
      const bodyRead = JSON.parse(options.body as string);
      // eslint-disable-next-line no-param-reassign
      options.body = SuperJSON.stringify(bodyRead);
    }

    if (options) {
      // eslint-disable-next-line no-param-reassign
      options.credentials = "include";
    }

    return fetch(url, options);
  },
  onResponse: async (response) => {
    const text = await response.text();
    return SuperJSON.parse(text);
  },
});

export type InferInput = InferTreatyQueryInput<App>;
export type InferOutput = InferTreatyQueryOutput<App>;
