import { loadStripe } from "@stripe/stripe-js";
import { dev } from "$app/environment";
import {
  PUBLIC_STRIPE_PUBLISHABLE_KEY_DEV,
  PUBLIC_STRIPE_PUBLISHABLE_KEY_PROD,
} from "$env/static/public";

let stripe: Awaited<ReturnType<typeof loadStripe>> = null;

loadStripe(dev ? PUBLIC_STRIPE_PUBLISHABLE_KEY_DEV : PUBLIC_STRIPE_PUBLISHABLE_KEY_PROD).then(
  (newStripe) => {
    stripe = newStripe;
  }
);

export const getStripe = () => stripe;
