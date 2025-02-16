import { posthog } from "posthog-js";
import { PUBLIC_POSTHOG_API_TOKEN } from "$env/static/public";
import { browser, building } from "$app/environment";

// this is a nasty hack, but without it sveltekit tries to use posthog
// while analysing the bundle, which fails because posthog is not available
// in the server environment
const hog = (browser && !building ? posthog.init(PUBLIC_POSTHOG_API_TOKEN) : null)!;

export { hog as posthog };
