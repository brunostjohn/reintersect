import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import { isZeroMutationMeta } from "@reintersect/zero-svelte";
import { captureException, startSpan, withScope } from "@sentry/sveltekit";
import {
  defaultShouldDehydrateMutation,
  dehydrate,
  hydrate,
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/svelte-query";
import { Option } from "effect";
import { parse, stringify } from "superjson";
import { onMount, setContext } from "svelte";
import { bearerKeyRoot, isBearerKey, isExpectedBearerFailure } from "$lib/analytics/bearerQueries";
import { printConsoleWelcomeMessage } from "$lib/logger";
import { shouldPersistQuery } from "$lib/queryPersistence";
import { dev } from "$lib/utils";

export const reportZeroMutationError: ZeroMutationErrorReporter = ({ error, mutatorName, phase }) =>
  captureException(error, {
    tags: { mutatorName, mutationPhase: phase },
  });

const reportBearerFailure = (error: Error, root: string) => {
  if (isExpectedBearerFailure(error)) return;

  captureException(error, { tags: { bearerKeyRoot: root } });
};

export const createQueryClients = () => {
  const MAX_AGE = 1000 * 60 * 60 * 24;

  const LOCALSTORAGE_CACHE_KEY = "reintersect::queryCache";

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnMount: false,
        gcTime: MAX_AGE,
        experimental_prefetchInRender: true,
      },
    },
    queryCache: new QueryCache({
      onError(error, query) {
        const bearerRoot = bearerKeyRoot(query.queryKey);
        if (Option.isSome(bearerRoot)) {
          reportBearerFailure(error, bearerRoot.value);
          return;
        }

        withScope((scope) => {
          scope.setContext("query", {
            queryHash: query.queryHash,
          });
          scope.setFingerprint([query.queryHash.replaceAll(/[0-9]/g, "0")]);

          captureException(error, {
            extra: {
              queryKey: query.queryKey,
              queryHash: query.queryHash,
              gcTime: query.gcTime,
              // @ts-expect-error - this is fine
              isFetchingOptimistic: query.isFetchingOptimistic,
              isStale: query.isStale(),
              isActive: query.isActive(),
              observersCount: query.getObserversCount(),
              isDisabled: query.isDisabled(),
              meta: query.meta,
              observers: query.observers,
              options: query.options,
              state: query.state,
            },
          });
        });
      },
    }),
    mutationCache: new MutationCache({
      onError: (err, variables, context, mutation) => {
        if (isZeroMutationMeta(mutation.meta)) return;

        const bearerRoot = bearerKeyRoot(mutation.options.mutationKey);
        if (Option.isSome(bearerRoot)) {
          reportBearerFailure(err, bearerRoot.value);
          return;
        }

        withScope((scope) => {
          scope.setContext("mutation", {
            mutationId: mutation.mutationId,
            variables: mutation.state.variables,
          });
          if (mutation.options.mutationKey) {
            scope.setFingerprint(Array.from(mutation.options.mutationKey) as string[]);
          }
          captureException(err, {
            extra: {
              mutationId: mutation.mutationId,
              gcTime: mutation.gcTime,
              meta: mutation.meta,
              options: mutation.options,
              state: mutation.state,
              variables,
              context,
            },
          });
        });
      },
    }),
  });

  setContext("$$_queryClient", queryClient);

  const saveClient = () =>
    startSpan({ name: "cache.saveClient" }, (span) => {
      if (dev) console.log("SAVING CLIENT!");

      span.setAttribute("build", import.meta.env.VITE_APP_VERSION);

      localStorage.setItem(
        LOCALSTORAGE_CACHE_KEY,
        stringify({
          build: import.meta.env.VITE_APP_VERSION,
          timestamp: Date.now(),
          clientState: dehydrate(queryClient, {
            shouldDehydrateQuery: (query) =>
              shouldPersistQuery(query) && !isBearerKey(query.queryKey),
            shouldDehydrateMutation: (mutation) =>
              defaultShouldDehydrateMutation(mutation) &&
              !isBearerKey(mutation.options.mutationKey),
          }),
        }),
      );
    });

  const hydrateClient = () =>
    startSpan({ name: "cache.hydrateClient" }, (span) => {
      if (dev) console.log("REHYDRATING CLIENT!");

      span.setAttribute("build", import.meta.env.VITE_APP_VERSION);

      try {
        const storeValue = localStorage.getItem(LOCALSTORAGE_CACHE_KEY);
        if (!storeValue) return;

        const persistedValue = parse(storeValue) as {
          build: string;
          timestamp: number;
          clientState: unknown;
        };

        if (
          persistedValue?.build === import.meta.env.VITE_APP_VERSION &&
          persistedValue?.timestamp
        ) {
          const expired = Date.now() - persistedValue.timestamp > MAX_AGE;
          if (!expired) hydrate(queryClient, persistedValue.clientState);
        } else {
          localStorage.removeItem(LOCALSTORAGE_CACHE_KEY);
        }
      } catch (error) {
        captureException(error);
        // remove persisted client on any error
        localStorage.removeItem(LOCALSTORAGE_CACHE_KEY);
      }
    });

  const unload = () =>
    startSpan({ name: "cache.unload" }, (span) => {
      span.setAttribute("build", import.meta.env.VITE_APP_VERSION);

      saveClient();
    });

  onMount(() => {
    printConsoleWelcomeMessage();

    hydrateClient();
    queryClient.mount();

    return () => {
      queryClient.unmount();
      unload();
    };
  });

  return {
    queryClient,
    unload,
  };
};
