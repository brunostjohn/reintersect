<script lang="ts">
  import "@reintersect/tailwind-config/styles.css";
  // import { RenderScan } from "svelte-render-scan";
  import {
    hydrate,
    dehydrate,
    MutationCache,
    QueryCache,
    QueryClient,
    QueryClientProvider,
  } from "@tanstack/svelte-query";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { NuqsAdapter } from "nuqs-svelte/adapters/svelte-kit";
  import type { App } from "@reintersect/backend";
  import { captureException, startSpan, withScope } from "@sentry/sveltekit";
  import SuperJSON, { parse, stringify } from "superjson";
  import { SvelteQueryDevtools } from "@tanstack/svelte-query-devtools";
  import { onMount, setContext } from "svelte";
  import { posthog, eden, queries } from "$lib";
  import { afterNavigate, goto } from "$app/navigation";
  import { useIsDesktop, useSession } from "$lib/hooks";
  import { API_URL } from "$lib/constants";
  import { dev } from "$app/environment";
  import type { LayoutProps } from "./$types";
  import { defaultLogger, printConsoleWelcomeMessage } from "./logger";
  import { EdenClient, loggerLink, httpBatchSubscriptionLink } from "@ap0nia/eden";
  import { UpdatePlease } from "$lib/components";
  import UrScreenSmallBestie from "$lib/components/UrScreenSmallBestie.svelte";

  const { children }: LayoutProps = $props();

  const MAX_AGE = 1000 * 60 * 60 * 24;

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
        fetcher: (url, options) => fetch(url, { ...options, credentials: "include" }),
      }),
    ],
  });

  eden.treaty.client = edenClient;
  queries.treaty.client = edenClient;

  afterNavigate(() => posthog.capture("$pageview"));

  setContext("$$_queryClient", queryClient);

  const LOCALSTORAGE_CACHE_KEY = "reintersect::queryCache";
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

  const unload = () =>
    startSpan({ name: "cache.unload" }, (span) => {
      span.setAttribute("build", import.meta.env.VITE_APP_VERSION);

      saveClient();
    });

  const isDesktop = useIsDesktop();
  $effect(() => {
    if (!isDesktop.current) return;

    const unlisten = window.reiDesktop.onRequestNavigate((url) => {
      goto(url);
    });

    return () => {
      unlisten();
    };
  });

  onMount(() => {
    printConsoleWelcomeMessage();

    hydrateClient();
    queryClient.mount();
    queryClient.invalidateQueries({ queryKey: ["session"] });
    queryClient.refetchQueries({ queryKey: ["session"] });

    return () => {
      queryClient.unmount();
    };
  });

  const session = useSession();
  const orgs = eden.organisations.get.createQuery();
  const UNAUTHENTICATED_ROUTES = ["/auth", "/onboarding/you", "/onboarding/organisation"];
  // $effect(() => {
  //   if ($session.isFetching) return;

  //   if (
  //     (!$session.data?.user &&
  //       !UNAUTHENTICATED_ROUTES.some((route) => page.url.pathname.startsWith(route))) ||
  //     (!$session.data?.user && page.url.pathname === "/auth/sso/featurebase")
  //   ) {
  //     goto("/auth");
  //   }

  //   if ($session.data?.user && page.url.pathname === "/auth") {
  //     goto("/");
  //   }

  //   if (
  //     $session.data?.user &&
  //     !($session.data?.user.firstName || $session.data?.user.lastName) &&
  //     page.url.pathname !== "/onboarding/you"
  //   ) {
  //     goto("/onboarding/you");
  //   }

  //   if (
  //     $session.data?.user &&
  //     page.url.pathname === "/onboarding/you" &&
  //     $session.data?.user.firstName &&
  //     $session.data?.user.lastName
  //   ) {
  //     goto("/");
  //   }

  //   if (
  //     $session.data?.user &&
  //     page.url.pathname !== "/onboarding/you" &&
  //     page.url.pathname !== "/onboarding/organisation" &&
  //     $orgs.data &&
  //     $orgs.data.length < 1
  //   ) {
  //     goto("/onboarding/organisation");
  //   }

  //   if (
  //     $session.data?.user &&
  //     page.url.pathname === "/onboarding/organisation" &&
  //     $orgs.data?.length
  //   ) {
  //     goto("/");
  //   }
  // });

  onMount(() => {
    setTimeout(() => {
      if (globalThis.RE_IN_DESKTOP_ENV) {
        document.body.classList.add("re-in-desktop-env");
      }
    }, 500);
  });
</script>

<!-- {#if dev}
  <RenderScan />
{/if} -->

<svelte:window onbeforeunload={unload} />
<!-- <ModeWatcher /> -->
<Toaster />
<UpdatePlease />
<NuqsAdapter>
  <Tooltip.Provider delayDuration={700}>
    <QueryClientProvider client={queryClient}>
      <UrScreenSmallBestie />
      {@render children()}
      {#if dev}
        <SvelteQueryDevtools buttonPosition="bottom-right" />
      {/if}
    </QueryClientProvider>
  </Tooltip.Provider>
</NuqsAdapter>
