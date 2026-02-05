import type { Member } from "@reintersect/database";
import { captureException } from "@sentry/sveltekit";
import { createQuery } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { auth } from "$lib/authClient";
import { eq, MemberRPCClient } from "$lib/effect";
import { BetterAuthClientError } from "$lib/effect/errors";
import { dev } from "$lib/utils";

export type Subscription = Effect.Effect.Success<ReturnType<typeof getSubs>>[number];

const wrapBetterAuth = <R>(errorText: string, fn: (client: typeof auth) => Promise<R>) =>
  Effect.tryPromise({
    try: async () => await fn(auth),
    catch: (error) => new BetterAuthClientError({ message: errorText, cause: error }),
  });

const getSubs = (id: string) =>
  wrapBetterAuth("Failed to get subscriptions", (client) =>
    client.subscription.list({
      query: {
        customerType: "organization",
        referenceId: id,
      },
      fetchOptions: { throw: true },
    }),
  );

type TAuthClient = typeof auth;
type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member } & {
  featurebaseHash?: string;
  featurebaseToken?: string;
  intercomHash?: string;
  intercomToken?: string;
  genericJWT?: string;
  meilisearchToken?: string;
  activeSubscription?: Effect.Effect.Success<ReturnType<typeof getSubs>>[number];
  subscriptions?: Effect.Effect.Success<ReturnType<typeof getSubs>>;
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
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: true,
      refetchIntervalInBackground: true,
      refetchInterval: 12 * 60 * 60 * 1000,
      queryFn: Effect.fnUntraced(function* () {
        const sesh = yield* wrapBetterAuth("Failed to get session", (client) =>
          client.getSession({
            query: { disableCookieCache: true },
            fetchOptions: { throw: true },
          }),
        );

        if (!(sesh && sesh.session)) {
          return {
            session: undefined,
            member: undefined,
            intercomHash: undefined,
            intercomToken: undefined,
            featurebaseHash: undefined,
            featurebaseToken: undefined,
          };
        }

        const { session, ...rest } = sesh;

        // @ts-expect-error - this exists
        const orgId = session.activeOrganizationId as string;

        return yield* getSessionExtras(orgId).pipe(
          Effect.map(({ member, ...hashes }) => ({
            ...rest,
            member,
            ...hashes,
            session,
          })),
          Effect.catchAll((error) =>
            Effect.gen(function* () {
              yield* Effect.sync(() => captureException(error));
              if (dev) console.error(error);

              return {
                ...rest,
                session,
                member: undefined,
                intercomHash: undefined,
                intercomToken: undefined,
                featurebaseHash: undefined,
                featurebaseToken: undefined,
                meilisearchToken: undefined,
                activeSubscription: undefined,
                subscriptions: undefined,
              };
            }),
          ),
        );
      }),
    }),
  );
