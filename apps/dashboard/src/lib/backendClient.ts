import type { App } from "@reintersect/backend";
import {
  createEdenTreatySvelteQuery,
  type InferTreatyQueryInput,
  type InferTreatyQueryOutput,
} from "@ap0nia/eden-svelte-query";
import { API_URL } from "./constants";

export const eden = createEdenTreatySvelteQuery<App>({
  domain: API_URL,
  abortOnUnmount: true,
});

export type InferInput = InferTreatyQueryInput<App>;
export type InferOutput = InferTreatyQueryOutput<App>;
