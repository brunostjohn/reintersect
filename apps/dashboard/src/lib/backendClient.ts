import type { App } from "@reintersect/backend";
import { edenTreatySvelteQuery } from "@ap0nia/eden-svelte-query";
import { edenTreatyTanstackQuery } from "@ap0nia/eden-tanstack-query";
import type { EdenTreatyInferInput, EdenTreatyInferOutput } from "@ap0nia/eden";
import { treaty } from "@elysiajs/eden";
import SuperJSON, { stringify, parse } from "superjson";
import { API_URL } from "./constants";
import { dev } from "$app/environment";
import { dehydrate, hydrate, QueryClient, QueryCache, MutationCache } from "@tanstack/svelte-query";
import { EdenClient, loggerLink, httpBatchSubscriptionLink } from "@ap0nia/eden";
import { defaultLogger, printConsoleWelcomeMessage } from "./logger";
import { captureException, startSpan, withScope } from "@sentry/sveltekit";
import { onMount, setContext } from "svelte";

export const eden = edenTreatySvelteQuery<App>(API_URL, {
  abortOnUnmount: true,
});

export const queries = edenTreatyTanstackQuery<App>(API_URL, {
  abortOnUnmount: true,
});

export const edenRaw = treaty<App>(API_URL, {
  fetcher: async (url, options) => {
    try {
      if (options && options?.body) {
        // Check if body is FormData (includes File objects)
        if (options.body instanceof FormData) {
          // Don't process FormData as it isn't stringifiable
        } else {
          // Only process JSON bodies
          const bodyRead = JSON.parse(options.body as string);
          options.body = stringify(bodyRead);
        }
      }
    } catch (error) {
      if (dev) console.warn("Failed to stringify body", error);
    }

    if (options) {
      options.credentials = "include";
    }

    return fetch(url, options);
  },
  onResponse: async (response) => {
    const text = await response.text();
    return parse(text);
  },
});

export type InferInput = EdenTreatyInferInput<App>;
export type InferOutput = EdenTreatyInferOutput<App>;

export const createQueryClients = () => {
  const MAX_AGE = 1000 * 60 * 60 * 24;

  const LOCALSTORAGE_CACHE_KEY = "reintersect::queryCache";

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnMount: false,
        gcTime: MAX_AGE,
      },
    },
    queryCache: new QueryCache({
      onError(error, query) {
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

  const edenClient = new EdenClient<App>({
    links: [
      loggerLink({
        logger: defaultLogger({
          colorMode: "css",
          withContext: true,
        }),
        enabled: (opts) => {
          if (dev && typeof window !== "undefined") {
            return true;
          }

          if (
            opts.direction === "down" &&
            opts.result &&
            "error" in opts.result &&
            opts.result.error
          ) {
            captureException(opts.result);
            return false;
          }

          return false;
        },
      }),
      httpBatchSubscriptionLink({
        endpoint: `${API_URL}/batch`,
        transformer: SuperJSON,
        types: false,
        stream: true,
        // @ts-expect-error - this is fine
        fetcher: (url, options) => fetch(url, { ...options, credentials: "include" }),
      }),
    ],
  });

  eden.treaty.client = edenClient;
  queries.treaty.client = edenClient;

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
          clientState: dehydrate(queryClient, {}),
        })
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
    edenClient,
  };
};
