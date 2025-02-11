<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { auth } from "$lib";
  import "@reintersect/tailwind-config/styles.css";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { ModeWatcher } from "mode-watcher";

  const { children } = $props();

  const queryClient = new QueryClient();

  const UNPROTECTED_PATHS = ["/auth"];
  const inUnprotectedPath = $derived(
    UNPROTECTED_PATHS.some((path) => page.url.pathname.startsWith(path))
  );
  const sessionStore = auth.useSession();
  const { data: session, error: sessionError } = $derived($sessionStore);
  const orgStore = auth.useListOrganizations();
  const { data: orgs, error: orgsError } = $derived($orgStore);

  $effect(() => {
    if (inUnprotectedPath && session) {
      goto("/");
    }

    if (!inUnprotectedPath && !session && !sessionError) {
      goto("/auth");
    }

    if (
      session &&
      !sessionError &&
      orgs &&
      !orgsError &&
      (orgs.length === 0 ||
        !session?.user?.firstName ||
        !session?.user?.lastName ||
        session?.user?.firstName?.length === 0 ||
        session?.user?.lastName?.length === 0)
    ) {
      goto("/onboarding");
    }
  });
</script>

<ModeWatcher />
<Toaster />
<QueryClientProvider client={queryClient}>
  {@render children()}
</QueryClientProvider>
