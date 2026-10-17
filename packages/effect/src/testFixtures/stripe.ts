import type StripeClient from "stripe";
import { Context, Effect, Layer } from "effect";
import { Stripe } from "#services/stripe";

interface RetrievedSubscription {
  subscriptionId: string;
  params?: StripeClient.SubscriptionRetrieveParams;
}

interface UpdatedSubscriptionItem {
  subscriptionItemId: string;
  options: StripeClient.SubscriptionItemUpdateParams;
}

const stubLastResponse: StripeClient.Response<unknown>["lastResponse"] = {
  headers: {},
  requestId: "test-request-id",
  statusCode: 200,
};

export class StripeTest extends Context.Tag("@reintersect/effect/testFixtures/stripe")<
  StripeTest,
  {
    getRetrievedSubscriptions: Effect.Effect<RetrievedSubscription[]>;
    getUpdatedSubscriptionItems: Effect.Effect<UpdatedSubscriptionItem[]>;
    setSubscription: (id: string, subscription: StripeClient.Subscription) => Effect.Effect<void>;
  }
>() {}

const StripeTestLive = Layer.effect(
  StripeTest,
  Effect.sync(() => {
    const retrievedSubscriptions = [] as RetrievedSubscription[];
    const updatedSubscriptionItems = [] as UpdatedSubscriptionItem[];
    const subscriptions = new Map<string, StripeClient.Subscription>();

    return {
      getRetrievedSubscriptions: Effect.succeed(retrievedSubscriptions),
      getUpdatedSubscriptionItems: Effect.succeed(updatedSubscriptionItems),
      setSubscription: (id: string, subscription: StripeClient.Subscription) =>
        Effect.sync(() => {
          subscriptions.set(id, subscription);
        }),
      _subscriptions: subscriptions,
    };
  }),
);

const StripeTestService = Layer.effect(
  Stripe,
  Effect.gen(function* () {
    const stripe = yield* StripeTest;
    const internal = stripe as typeof stripe & {
      _subscriptions: Map<string, StripeClient.Subscription>;
    };

    return {
      _tag: "@reintersect/backend/stripe/Stripe" as const,
      subscriptions: {
        retrieve: Effect.fn("stripe.subscriptions.retrieve.test")(function* (
          subscriptionId: string,
          params?: StripeClient.SubscriptionRetrieveParams,
        ) {
          const retrieved = yield* stripe.getRetrievedSubscriptions;
          retrieved.push({ subscriptionId, params });

          const sub = internal._subscriptions.get(subscriptionId);
          const base =
            sub ?? ({ id: subscriptionId, object: "subscription" } as StripeClient.Subscription);
          return Object.assign(base, {
            lastResponse: stubLastResponse,
          }) as StripeClient.Response<StripeClient.Subscription>;
        }),
      },
      subscriptionItems: {
        update: Effect.fn("stripe.subscriptionItems.update.test")(function* (
          subscriptionItemId: string,
          options: StripeClient.SubscriptionItemUpdateParams,
        ) {
          const updated = yield* stripe.getUpdatedSubscriptionItems;
          updated.push({ subscriptionItemId, options });

          return Object.assign(
            {
              id: subscriptionItemId,
              object: "subscription_item",
            } as StripeClient.SubscriptionItem,
            { lastResponse: stubLastResponse },
          ) as StripeClient.Response<StripeClient.SubscriptionItem>;
        }),
      },
    };
  }),
);

export const StripeTestLayer = Layer.mergeAll(
  StripeTestLive,
  StripeTestService.pipe(Layer.provide(StripeTestLive)),
);
