import { posthog, type BeforeSendFn } from "posthog-js";
import { PUBLIC_POSTHOG_API_TOKEN } from "$env/static/public";
import { browser, building, dev } from "$app/environment";

export const printAndDropEverything: BeforeSendFn = (result: unknown) => {
  // eslint-disable-next-line no-console
  // console.log("Would have sent event:", result);
  return null;
};

// this is a nasty hack, but without it sveltekit tries to use posthog
// while analysing the bundle, which fails because posthog is not available
// in the server environment
const hog = (
  browser && !building
    ? posthog.init(PUBLIC_POSTHOG_API_TOKEN, {
        debug: true,
        // eslint-disable-next-line camelcase
        before_send: dev ? printAndDropEverything : undefined,
      })
    : null
)!;

export { hog as posthog };
