import type { Subscription as StripeSubscription } from "@better-auth/stripe";
import type { Member } from "@reintersect/database";
import { createQuery } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { auth } from "$lib/authClient";
import { APIClient, eq, MemberRPCClient } from "$lib/effect";
import { BetterAuthClientError } from "$lib/effect/errors";

export type Subscription = StripeSubscription;

const wrapBetterAuth = <R>(errorText: string, fn: (client: typeof auth) => Promise<R>) =>
  Effect.tryPromise({
    try: async () => await fn(auth),
    catch: (error) => new BetterAuthClientError({ message: errorText, cause: error }),
  });

const getSubs = (id: string) =>
  wrapBetterAuth<Subscription[]>(
    "Failed to get subscriptions",
    async (client) =>
      (await client.subscription.list({
        query: {
          customerType: "organization",
          referenceId: id,
        },
        fetchOptions: { throw: true },
      })) as Subscription[],
  );

type TAuthClient = typeof auth;
type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member } & {
  featurebaseHash?: string;
  featurebaseToken?: string;
  intercomHash?: string;
  intercomToken?: string;
  genericJWT?: string;
  meilisearchToken?: string;
  activeSubscription?: Subscription;
  subscriptions?: Subscription[];
};

const getSessionExtras = Effect.fnUntraced(function* (orgId: string) {
  const client = yield* MemberRPCClient;

  const member = yield* wrapBetterAuth("Failed to get member", (client) =>
    client.organization.getActiveMember({
      fetchOptions: { throw: true },
    }),
  );

  const getSubsResult = getSubs(orgId).pipe(
    Effect.map((subs) => {
      const activeSub = subs.find((sub) => sub.status === "active");
      const pastDueSub = subs.find((sub) => sub.status === "past_due");
      const sub = activeSub ?? pastDueSub;
      return { subscriptions: subs, activeSubscription: sub };
    }),
  );

  const hashes = yield* Effect.all([
    client.GetIntercomJWT(),
    client.GetFeaturebaseJWT(),
    client.GetMeilisearchJWT(),
    getSubsResult,
  ]).pipe(
    Effect.map(
      ([
        { hash: intercomHash, token: intercomToken },
        { hash: featurebaseHash, token: featurebaseToken },
        { token: meilisearchToken },
        { subscriptions, activeSubscription },
      ]) => ({
        intercomHash,
        intercomToken,
        featurebaseHash,
        featurebaseToken,
        meilisearchToken,
        activeSubscription,
        subscriptions,
      }),
    ),
  );

  return { ...hashes, member };
});

export const createAuthQuery = () =>
  createQuery(() =>
    eq.queryOptions({
      queryKey: ["authContext"],
      // refetchOnWindowFocus: false,
      // refetchOnReconnect: false,
      // refetchOnMount: true,
      refetchIntervalInBackground: true,
      refetchInterval: 20 * 1000,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        const authData = yield* client.User.getAuthData().pipe(
          Effect.catchTags({
            BetterAuthError: () =>
              Effect.succeed({
                _tag: "Nothing" as const,
              }),
            GenericError: () => Effect.succeed({ _tag: "Nothing" as const }),
            UnauthorizedError: () => Effect.succeed({ _tag: "Nothing" as const }),
          }),
        );

        if (authData._tag === "Nothing") {
          return {
            _tag: "Nothing" as const,
            session: undefined,
            member: undefined,
            intercomHash: undefined,
            intercomToken: undefined,
            featurebaseHash: undefined,
            featurebaseToken: undefined,
          };
        }

        if (authData._tag === "Partial") {
          return {
            _tag: "Partial" as const,
            session: authData.session,
            user: authData.user,
          };
        }

        if (authData._tag === "Full") {
          return {
            _tag: "Full" as const,
            session: authData.session,
            user: authData.user,
            member: authData.member,
            intercomHash: authData.intercom.hash,
            intercomToken: authData.intercom.token,
            featurebaseToken: authData.featurebase.token,
            meilisearchToken: authData.meilisearch.token,
            activeSubscription: authData.activeSubscription,
            subscriptions: authData.subscriptions,
          };
        }

        throw new Error("Invalid auth data");
      }),
    }),
  );
