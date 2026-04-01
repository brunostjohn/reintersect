import { Config, Effect, Option, Redacted } from "effect";
import StripeClient from "stripe";
import {
  StripeCreateClientCause,
  StripeError,
  StripeRetrieveSubscriptionCause,
  StripeUpdateSubscriptionItemCause,
} from "@/errors/stripe";

export class Stripe extends Effect.Service<Stripe>()("@reintersect/backend/stripe/Stripe", {
  effect: Effect.gen(function* () {
    const stripeKey = yield* Config.redacted("STRIPE_SECRET_KEY_V2");
    const client = yield* Effect.try({
      try: () => new StripeClient(Redacted.value(stripeKey)),
      catch: (e) =>
        new StripeError({
          cause: new StripeCreateClientCause({
            originalError: Option.some(e),
            message: "Failed to create Stripe client",
            method: "Stripe.createClient",
          }),
        }),
    });

    return {
      subscriptions: {
        retrieve: Effect.fn("stripe.subscriptions.retrieve")(function* (
          subscriptionId: string,
          params?: StripeClient.SubscriptionRetrieveParams,
          otherOptions?: StripeClient.RequestOptions,
        ) {
          return yield* Effect.tryPromise({
            try: async () =>
              await client.subscriptions.retrieve(subscriptionId, params, otherOptions),
            catch: (e) =>
              new StripeError({
                cause: new StripeRetrieveSubscriptionCause({
                  originalError: Option.some(e),
                  message: "Failed to retrieve subscription",
                  method: "Stripe.subscriptions.retrieve",
                }),
              }),
          });
        }),
      },
      subscriptionItems: {
        update: Effect.fn("stripe.subscriptionItems.update")(function* (
          subscriptionItemId: string,
          options: StripeClient.SubscriptionItemUpdateParams,
          otherOptions?: StripeClient.RequestOptions,
        ) {
          return yield* Effect.tryPromise({
            try: async () =>
              await client.subscriptionItems.update(subscriptionItemId, options, otherOptions),
            catch: (e) =>
              new StripeError({
                cause: new StripeUpdateSubscriptionItemCause({
                  originalError: Option.some(e),
                  message: "Failed to update subscription item",
                  method: "Stripe.subscriptionItems.update",
                }),
              }),
          });
        }),
      },
    };
  }),
}) {}
