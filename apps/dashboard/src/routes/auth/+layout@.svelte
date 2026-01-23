<script lang="ts">
  import { createAuthQuery } from "$lib/components/authQuery";
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useTitleOverride } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();

  // @ts-expect-error - this exists
  const assertOrganization = () => !!authQuery.data?.session?.activeOrganizationId;
  const assertUser = () => !!authQuery.data?.user?.id;
  const assertUserCompletedOnboarding = () =>
    // @ts-expect-error - this exists
    !!authQuery.data?.user?.firstName && !!authQuery.data?.user?.lastName;
  const assertActiveSubscription = () => !!authQuery.data?.activeSubscription;

  onMount(() => {
    authQuery.refetch().then(() => {
      if (!assertUser()) {
        return;
      }

      if (!assertUserCompletedOnboarding()) {
        goto(resolve("/onboarding"));
        return;
      }

      if (!assertOrganization() && page.url.pathname !== "/auth/pick-org") {
        goto(resolve("/auth/pick-org"));
        return;
      }

      if (
        !assertActiveSubscription() &&
        page.url.pathname !== "/auth/no-subscription" &&
        page.url.pathname !== "/auth/pick-org" &&
        page.url.pathname !== "/onboarding/subscription"
      ) {
        goto(resolve("/auth/no-subscription"));
        return;
      }

      if (
        !assertActiveSubscription() &&
        (page.url.pathname === "/auth/no-subscription" ||
          page.url.pathname === "/auth/pick-org" ||
          page.url.pathname === "/onboarding/subscription")
      ) {
        return;
      }

      goto(resolve("/"));
    });
  });

  const titleStore = useTitleOverride();
</script>

<svelte:head>
  <title>{titleStore.title}</title>
</svelte:head>

<div class="bg-background flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
  <div class="w-full max-w-sm">
    {@render children()}
  </div>
</div>
