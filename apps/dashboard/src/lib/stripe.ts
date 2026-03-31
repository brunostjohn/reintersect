import { loadStripe } from "@stripe/stripe-js";
import { dev } from "$lib/utils";
import {
  PUBLIC_STRIPE_PUBLISHABLE_KEY_DEV,
  PUBLIC_STRIPE_PUBLISHABLE_KEY_PROD,
} from "$env/static/public";

let stripe: Awaited<ReturnType<typeof loadStripe>> = null;

// biome-ignore lint/nursery/noFloatingPromises: a little bit jank but we need it to be loaded
loadStripe(dev ? PUBLIC_STRIPE_PUBLISHABLE_KEY_DEV : PUBLIC_STRIPE_PUBLISHABLE_KEY_PROD).then(
  (newStripe) => {
    stripe = newStripe;
  },
);

export const getStripe = () => stripe;
