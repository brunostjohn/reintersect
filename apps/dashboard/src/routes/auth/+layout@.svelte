<script lang="ts">
  import { createAuthQuery } from "$lib/components/authQuery";
  // eslint-disable-next-line import-x/no-duplicates
  import { fromStore } from "svelte/store";
  import type { Snippet } from "svelte";
  // eslint-disable-next-line import-x/no-duplicates
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery__store = createAuthQuery();
  const authQuery = fromStore(authQuery__store);

  // @ts-expect-error - this exists
  const assertOrganization = () => !!authQuery.current.data?.session?.activeOrganizationId;
  const assertUser = () => !!authQuery.current.data?.user?.id;
  const assertUserCompletedOnboarding = () =>
    // @ts-expect-error - this exists
    !!authQuery.current.data?.user?.firstName && !!authQuery.current.data?.user?.lastName;

  onMount(() => {
    authQuery.current.refetch().then(() => {
      if (!assertUser()) {
        return;
      }

      if (!assertOrganization() && page.url.pathname !== "/auth/pick-org") {
        goto(resolve("/auth/pick-org"));
        return;
      }

      if (!assertUserCompletedOnboarding()) {
        goto(resolve("/onboarding"));
        return;
      }

      goto(resolve("/"));
    });
  });
</script>

<div class="bg-background flex min-h-svh flex-col items-center justify-center gap-6 p-6 md:p-10">
  <div class="w-full max-w-sm">
    {@render children()}
  </div>
</div>
