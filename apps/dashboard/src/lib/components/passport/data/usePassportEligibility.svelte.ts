import type { PassportQueryScope } from "./types";
import { createQuery } from "@tanstack/svelte-query";
import { Duration, Effect } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { APIClient, eq } from "$lib/effect";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
import { usePassportFeature } from "./usePassportFeature.svelte";

const ELIGIBILITY_STALE_MS = Duration.toMillis(Duration.minutes(2));

export const passportEligibilityQueryKey = ({ orgId, memberId }: PassportQueryScope) =>
  ["passport", "eligibility", orgId, memberId] as const;

class PassportEligibilityStore {
  readonly #auth = useAuthContext();
  readonly #feature = usePassportFeature();
  readonly #query;
  readonly #eligible;

  constructor(enabled: () => boolean) {
    this.#query = createQuery(() =>
      eq.queryOptions({
        queryKey: passportEligibilityQueryKey(this.#auth),
        queryFn: Effect.fnUntraced(function* () {
          const client = yield* APIClient;

          return yield* client.Passport.getPassportEligibility().pipe(
            Effect.catchTag("PassportUnavailableError", () => Effect.succeed({ eligible: false })),
          );
        }),
        enabled: this.#feature.current && enabled(),
        meta: UNPERSISTED_QUERY_META,
        staleTime: ELIGIBILITY_STALE_MS,
        refetchOnWindowFocus: true,
      }),
    );
    this.#eligible = $derived(this.#feature.current && this.#query.data?.eligible === true);
  }

  get eligible() {
    return this.#eligible;
  }
}

export const usePassportEligibility = (enabled: () => boolean) =>
  new PassportEligibilityStore(enabled);
