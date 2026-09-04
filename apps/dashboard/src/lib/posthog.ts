import { posthog } from "posthog-js";
import { browser, building } from "$app/environment";
import { dev } from "$lib/utils";
import { PUBLIC_POSTHOG_API_TOKEN, PUBLIC_POSTHOG_DEV_API_TOKEN } from "$env/static/public";

// export const printAndDropEverything: BeforeSendFn = (result: unknown) =>
//   // eslint-disable-next-line no-console
//   // console.log("Would have sent event:", result);
//   null;

const isProductionDeployment = import.meta.env.APP_DEPLOYMENT_ENV === "production";

const projectToken = isProductionDeployment
  ? PUBLIC_POSTHOG_API_TOKEN
  : PUBLIC_POSTHOG_DEV_API_TOKEN;

const SCROLL_MEASUREMENT_OFF = { disable_scroll_properties: true };

// this is a nasty hack, but without it sveltekit tries to use posthog
// while analysing the bundle, which fails because posthog is not available
// in the server environment
// biome-ignore lint/style/noNonNullAssertion: this is a hack
const hog = (
  browser && !building
    ? posthog.init(projectToken, {
        debug: dev,
        api_host: "https://n.reintersect.com",
        ui_host: "https://eu.posthog.com",
        person_profiles: "identified_only",
        defaults: "2025-05-24",
        persistence: "localStorage",
        persistence_name: "reintersect::hog",
        autocapture: !dev,
        ...SCROLL_MEASUREMENT_OFF,
        loaded: (ph) => {
          if (!dev) return;

          ph.opt_out_capturing();
          ph.set_config({ disable_session_recording: true });
        },
      })
    : null
)!;

export { hog as posthog };
