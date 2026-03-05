<script lang="ts">
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { useTitleOverride } from "$lib/hooks";
  import { dev } from "$lib/utils";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();

  const assertOrganization = (data: typeof authQuery.data) => !!data?.session?.activeOrganizationId;
  const assertUser = (data: typeof authQuery.data) => !!data?.user?.id;
  const assertUserCompletedOnboarding = (data: typeof authQuery.data) =>
    !!data?.user?.firstName && !!data?.user?.lastName;
  const assertActiveSubscription = (data: typeof authQuery.data) => !!data?.activeSubscription;

  onMount(() => {
    authQuery.refetch().then((a) => {
      if (!assertUser(a.data)) {
        if (dev) console.warn("no user, redirecting to auth");
        return;
      }

      if (!assertUserCompletedOnboarding(a.data)) {
        if (dev) console.warn("no user completed onboarding, redirecting to onboarding");
        goto(resolve("/onboarding"));
        return;
      }

      // dont redirect to subscription pages if accepting invite to a presumably paid org.
      if (page.url.pathname.startsWith("/auth/accept-invite")) {
        return;
      }

      if (!assertOrganization(a.data) && page.url.pathname !== "/auth/pick-org") {
        if (dev) console.warn("no organization, redirecting to pick org");
        goto(resolve("/auth/pick-org"));
        return;
      }

      if (
        !assertActiveSubscription(a.data) &&
        page.url.pathname !== "/auth/no-subscription" &&
        page.url.pathname !== "/auth/pick-org"
      ) {
        if (dev) console.warn("no active subscription, redirecting to no subscription");
        goto(resolve("/auth/no-subscription"));
        return;
      }

      if (
        !assertActiveSubscription(a.data) &&
        (page.url.pathname === "/auth/no-subscription" || page.url.pathname === "/auth/pick-org")
      ) {
        if (dev)
          console.warn("no active subscription and on no subscription or pick org page, returning");
        return;
      }

      if (dev) console.warn("redirecting to /");
      goto(resolve("/"));
    });
  });

  const titleStore = useTitleOverride();
</script>

<svelte:head> <title>{titleStore.title}</title> </svelte:head>

<div class="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10">
  <div class="w-full" class:max-w-sm={!(page.url.pathname === "/auth/no-subscription")}>
    {@render children()}
  </div>
</div>
