import { queryOptions } from "@tanstack/react-query";
import { Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { ReintersectClientRuntime } from "@/lib/effect/client";

const snoozedOffers = new Set<string>();

const offerScope = (userId: string, organizationId: string) => `${userId}:${organizationId}`;

export const snoozeDomainJoinOffer = (userId: string, organizationId: string) => {
  snoozedOffers.add(offerScope(userId, organizationId));
};

export const isDomainJoinOfferSnoozed = (userId: string, organizationId: string) =>
  snoozedOffers.has(offerScope(userId, organizationId));

export const domainJoinOfferQueryKey = (userId: string) => ["domainJoinOffer", userId] as const;

export const domainJoinOfferQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: domainJoinOfferQueryKey(userId),
    queryFn: ({ signal }) =>
      ReintersectClientRuntime.runPromise(
        Effect.flatMap(APIClient, (client) => client.User.getAuthData()),
        { signal },
      ).then((data) => data.domainJoinOffer),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
