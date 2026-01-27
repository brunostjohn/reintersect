import { Data, Effect, Redacted } from "effect";
import { Resource } from "@/resource";
import StripeClient from "stripe";

export class StripeError extends Data.TaggedError("StripeError")<{
  originalError: unknown;
  message: string;
  method: string;
}> {}

export class Stripe extends Effect.Service<Stripe>()("@reintersect/backend/stripe/Stripe", {
  dependencies: [Resource.Default],
  effect: Effect.gen(function* () {
    const resource = yield* Resource;

    const stripeKey = yield* resource.get("STRIPE_SECRET_KEY_V2");
    const client = yield* Effect.try({
      try: () => new StripeClient(Redacted.value(stripeKey).value),
      catch: (e) =>
        new StripeError({
          originalError: e,
          message: "Failed to create Stripe client",
          method: "Stripe.createClient",
        }),
    });

    return {
      subscriptions: {
        retrieve: Effect.fn("stripe.subscriptions.retrieve")(function* (
          subscriptionId: string,
          params?: StripeClient.SubscriptionRetrieveParams,
          otherOptions?: StripeClient.RequestOptions
        ) {
          return yield* Effect.tryPromise({
            try: async () =>
              await client.subscriptions.retrieve(subscriptionId, params, otherOptions),
            catch: (e) =>
              new StripeError({
                originalError: e,
                message: "Failed to retrieve subscription",
                method: "Stripe.subscriptions.retrieve",
              }),
          });
        }),
      },
      subscriptionItems: {
        update: Effect.fn("stripe.subscriptionItems.update")(function* (
          subscriptionItemId: string,
          options: StripeClient.SubscriptionItemUpdateParams,
          otherOptions?: StripeClient.RequestOptions
        ) {
          return yield* Effect.tryPromise({
            try: async () =>
              await client.subscriptionItems.update(subscriptionItemId, options, otherOptions),
            catch: (e) =>
              new StripeError({
                originalError: e,
                message: "Failed to update subscription item",
                method: "Stripe.subscriptionItems.update",
              }),
          });
        }),
      },
    };
  }),
}) {}
