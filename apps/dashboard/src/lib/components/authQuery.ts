import { createQuery } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { APIClient, eq } from "$lib/effect";

export const createAuthQuery = () =>
  createQuery(() =>
    eq.queryOptions({
      queryKey: ["authContext"],
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchIntervalInBackground: false,
      refetchInterval: 5 * 60 * 1000,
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
            domainJoinOffer: authData.domainJoinOffer,
            dismissedDomainJoinOffer: authData.dismissedDomainJoinOffer,
            usesPublicEmailDomain: authData.usesPublicEmailDomain,
            hasOrganizations: authData.hasOrganizations,
            workspaceAccess: authData.workspaceAccess,
            session: authData.session,
            user: authData.user,
          };
        }

        if (authData._tag === "Full") {
          return {
            _tag: "Full" as const,
            domainJoinOffer: authData.domainJoinOffer,
            dismissedDomainJoinOffer: authData.dismissedDomainJoinOffer,
            usesPublicEmailDomain: authData.usesPublicEmailDomain,
            workspaceAccess: authData.workspaceAccess,
            session: authData.session,
            user: authData.user,
            member: authData.member,
            intercomHash: authData.intercom.hash,
            intercomToken: authData.intercom.token,
            featurebaseHash: authData.featurebase.hash,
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
