<script lang="ts">
  import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
  import { auth, posthog, eden, useSession } from "$lib";
  import "@reintersect/tailwind-config/styles.css";
  import { Toaster } from "@reintersect/ui";
  import { dehydrate, hydrate, QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { ModeWatcher } from "mode-watcher";
  import type { LayoutProps } from "./$types";
  import { httpBatchLink, loggerLink } from "@ap0nia/eden-svelte-query";
  import { captureException } from "@sentry/sveltekit";
  import { dev } from "$app/environment";
  import SuperJSON from "superjson";
  import { API_URL } from "$lib/constants";
  import { SvelteQueryDevtools } from "@tanstack/svelte-query-devtools";
  import { onMount, setContext } from "svelte";
  import { page } from "$app/state";

  const { children }: LayoutProps = $props();

  const orgStore = auth.useListOrganizations();
  const { data: orgs, error: orgsError } = $derived($orgStore);
  const MAX_AGE = 1000 * 60 * 60 * 24;

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnMount: false,
        gcTime: MAX_AGE,
      },
    },
  });

  const client = eden.createClient({
    links: [
      loggerLink({
        enabled: (opts) => {
          if (dev && typeof window !== "undefined") {
            return true;
          }

          if (opts.direction === "down" && opts.result instanceof Error) {
            captureException(opts.result);
            return true;
          }

          return false;
        },
      }),
      httpBatchLink({
        endpoint: `${API_URL}/batch`,
        transformer: SuperJSON,
        fetcher: (url, options) => fetch(url, { ...options, credentials: "include" }),
      }),
    ],
  });

  const edenUtils = eden.createUtils({ client, queryClient });

  beforeNavigate(() => posthog.capture("$pageleave"));
  afterNavigate(() => posthog.capture("$pageview"));

  eden.setContext({ queryClient, client });

  setContext("$$_queryClient", queryClient);
  const LOCALSTORAGE_CACHE_KEY = "reintersect::queriessss";
  const hydrateClient = () => {
    try {
      const storeValue = localStorage.getItem(LOCALSTORAGE_CACHE_KEY);
      if (!storeValue) return;

      const persistedValue = JSON.parse(storeValue);

      if (persistedValue?.timestamp) {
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
  };
  const saveClient = () => {
    localStorage.setItem(
      LOCALSTORAGE_CACHE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        clientState: dehydrate(queryClient, {}),
      })
    );
  };

  const unload = () => {
    saveClient();
  };

  onMount(() => {
    hydrateClient();
    queryClient.mount();
    return () => {
      queryClient.unmount();
    };
  });

  const sessionStore = auth.useSession();
  const { data: session } = $derived($sessionStore);
  const UNAUTHENTICATED_ROUTES = ["/auth"];
  // $effect(() => {
  //   if (!session && !UNAUTHENTICATED_ROUTES.some((route) => page.url.pathname.startsWith(route))) {
  //     goto("/auth");
  //   }
  // });
</script>

<svelte:head>
  <title>Reintersect</title>
</svelte:head>
<svelte:window onbeforeunload={unload} />
<!-- <ModeWatcher /> -->
<Toaster />
<QueryClientProvider client={queryClient}>
  {@render children()}
  {#if dev}
    <SvelteQueryDevtools buttonPosition="bottom-right" />
  {/if}
</QueryClientProvider>
