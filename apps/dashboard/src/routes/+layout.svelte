<script lang="ts">
  import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
  import { page } from "$app/state";
  import { auth, posthog, eden } from "$lib";
  import "@reintersect/tailwind-config/styles.css";
  import { Toaster } from "@reintersect/ui";
  import { QueryClientProvider } from "@tanstack/svelte-query";
  import { ModeWatcher } from "mode-watcher";
  import type { LayoutProps } from "./$types";

  const { children, data }: LayoutProps = $props();

  const sessionStore = auth.useSession();
  const { data: session, error: sessionError } = $derived($sessionStore);
  const orgStore = auth.useListOrganizations();
  const { data: orgs, error: orgsError } = $derived($orgStore);

  const UNPROTECTED_PATHS = ["/auth"];
  $effect(() => {
    const inUnprotectedPath = UNPROTECTED_PATHS.some((path) => page.url.pathname.startsWith(path));
    if (inUnprotectedPath && session) {
      goto("/");
    }

    if (!inUnprotectedPath && !session && !sessionError) {
      goto("/auth");
    }

    if (
      session &&
      session.user &&
      !sessionError &&
      orgs &&
      !orgsError &&
      (orgs.length === 0 ||
        session?.user?.firstName?.length === 0 ||
        session?.user?.lastName?.length === 0)
    ) {
      goto("/onboarding");
    }
  });

  beforeNavigate(() => posthog.capture("$pageleave"));
  afterNavigate(() => posthog.capture("$pageview"));

  $effect(() => void eden.setContext(data));
</script>

<svelte:head>
  <title>Reintersect</title>
</svelte:head>

<ModeWatcher />
<Toaster />
<QueryClientProvider client={data.queryClient}>
  {@render children()}
</QueryClientProvider>
