import { createAuthClient } from "better-auth/svelte";

export const auth = createAuthClient({
  baseURL: "https://storybook.invalid/auth",
  fetchOptions: {
    customFetchImpl: (input, init) => globalThis.fetch(input, init),
  },
});
