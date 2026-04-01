import { handleErrorWithSentry, init } from "@sentry/sveltekit";
import { sentryOptions } from "$lib/sentry";
import { dev } from "$lib/utils";

if (!dev) {
  init(sentryOptions);
}

export const handleError = handleErrorWithSentry();
