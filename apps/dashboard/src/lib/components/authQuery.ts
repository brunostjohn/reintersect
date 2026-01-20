import { auth } from "$lib/authClient";
import { createQuery } from "@tanstack/svelte-query";
import type { Member } from "@reintersect/database";
import type { AuthContext } from "./AuthGuard.svelte";
import { edenRaw } from "$lib/backendClient";
import { captureException } from "@sentry/sveltekit";
import { dev } from "$lib/utils";

export type Subscription = Awaited<ReturnType<typeof getSubs>>[number];

const getSubs = async (id: string) =>
  await auth.subscription.list({
    query: {
      customerType: "organization",
      referenceId: id,
    },
    fetchOptions: { throw: true },
  });

type TAuthClient = typeof auth;
type SessionData = TAuthClient["$Infer"]["Session"] & { member?: Member } & {
  featurebaseHash?: string;
  featurebaseToken?: string;
  intercomHash?: string;
  intercomToken?: string;
  genericJWT?: string;
  meilisearchToken?: string;
  activeSubscription?: Awaited<ReturnType<typeof getSubs>>[number];
  subscriptions?: Awaited<ReturnType<typeof getSubs>>;
};

export const createAuthQuery = () =>
  createQuery(() => ({
    queryKey: ["authContext"],
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true,
    refetchIntervalInBackground: true,
    refetchInterval: 12 * 60 * 60 * 1000,
    queryFn: async () => {
      let genericJWT = "";

      const session = await auth.getSession({
        query: { disableCookieCache: true },
        fetchOptions: {
          throw: true,
          onResponse: (ctx) => {
            genericJWT = ctx.response.headers.get("set-auth-jwt") ?? "";
          },
        },
      });

      try {
        const member = (await auth.organization.getActiveMember({
          fetchOptions: { throw: true },
        })) as unknown as Member;

        const hashes = {
          featurebaseHash: undefined,
          featurebaseToken: undefined,
          intercomHash: undefined,
          intercomToken: undefined,
          meilisearchToken: undefined,
        } as Partial<AuthContext>;

        const [
          { data: featurebaseData, error: featurebaseError },
          { data: intercomData, error: intercomError },
          { data: meilisearchData, error: meilisearchError },
          subscriptionsUntyped,
        ] = await Promise.all([
          edenRaw.member.featurebase.get(),
          edenRaw.member.intercom.get(),
          edenRaw.member.meilisearch.get(),
          member.role === "admin" || member.role === "owner"
            ? getSubs(session.session.activeOrganizationId)
            : Promise.resolve([]),
        ]);

        const subscriptions = subscriptionsUntyped as Awaited<ReturnType<typeof getSubs>>;

        const activeSubscription = subscriptions.find(({ status }) => status === "active");
        const pastDueSubscription = subscriptions.find(({ status }) => status === "past_due");
        const sub = activeSubscription ?? pastDueSubscription;

        if (featurebaseData) {
          hashes.featurebaseHash = featurebaseData.userHash;
          hashes.featurebaseToken = featurebaseData.token;
        }

        if (intercomData) {
          hashes.intercomHash = intercomData.hash;
          hashes.intercomToken = intercomData.token;
        }

        if (meilisearchData) {
          hashes.meilisearchToken = meilisearchData.token;
        }

        const errors = [featurebaseError, intercomError, meilisearchError].filter(Boolean);

        if (errors.length > 0) {
          errors.forEach((error) => {
            if (dev) console.error(error);

            captureException(new Error("Failed to get hashes", { cause: error }));
          });
        }

        return {
          ...session,
          member,
          ...hashes,
          genericJWT,
          meilisearchToken: meilisearchData?.token,
          activeSubscription: member.role === "admin" || member.role === "owner" ? sub : undefined,
          subscriptions: member.role === "admin" || member.role === "owner" ? subscriptions : [],
        } as SessionData;
      } catch {
        return { ...session, meilisearchToken: undefined } as SessionData;
      }
    },
  }));
