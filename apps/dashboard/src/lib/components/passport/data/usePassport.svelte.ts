import type { PassportQueryScope, PassportState } from "./types";
import { toScene } from "@reintersect/passport-svelte";
import { createQuery } from "@tanstack/svelte-query";
import { Duration, Effect } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { APIClient, eq } from "$lib/effect";
import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";
import { resolvePassportAvatar } from "./sceneAvatar";

const PASSPORT_STALE_MS = Duration.toMillis(Duration.minutes(10));

const PASSPORT_RETRIES = 2;

const passportQueryKey = ({ orgId, memberId }: PassportQueryScope) =>
  ["passport", orgId, memberId] as const;

class PassportStore {
  readonly #auth = useAuthContext();
  readonly #query = createQuery(() =>
    eq.queryOptions({
      queryKey: passportQueryKey(this.#auth),
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.Passport.getPassport().pipe(
          Effect.map((passport) => ({ kind: "ready" as const, passport })),
          Effect.catchTag("PassportUnavailableError", () =>
            Effect.succeed({ kind: "unavailable" as const }),
          ),
        );
      }),
      meta: UNPERSISTED_QUERY_META,
      staleTime: PASSPORT_STALE_MS,
      gcTime: PASSPORT_STALE_MS,
      refetchOnWindowFocus: false,
      retry: PASSPORT_RETRIES,
    }),
  );

  readonly #data = $derived(this.#query.data);
  readonly #scene = $derived(
    this.#data?.kind === "ready" ? toScene(this.#data.passport, resolvePassportAvatar) : null,
  );
  readonly #state = $derived.by<PassportState>(() => {
    if (this.#data?.kind === "unavailable") return { status: "unavailable" };
    if (this.#scene) return { status: "ready", scene: this.#scene };
    if (this.#query.isError) return { status: "error" };

    return { status: "loading" };
  });

  get state() {
    return this.#state;
  }

  retry = () => {
    void this.#query.refetch();
  };
}

export const usePassport = () => new PassportStore();
