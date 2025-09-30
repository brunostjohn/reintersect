<script lang="ts">
  import type { Snippet } from "svelte";
  import { createAuthQuery } from "$lib/components/authQuery";
  // eslint-disable-next-line import-x/no-duplicates
  import { fromStore } from "svelte/store";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  // eslint-disable-next-line import-x/no-duplicates
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { useTitleOverride } from "$lib/hooks";
  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery__store = createAuthQuery();
  const authQuery = fromStore(authQuery__store);

  const assertUser = () => !!authQuery.current.data?.user?.id;
  // @ts-expect-error - this exists
  const assertOrganization = () => !!authQuery.current.data?.session?.activeOrganizationId;
  const assertHasName = () =>
    // @ts-expect-error - this exists
    !!authQuery.current.data?.user?.firstName && !!authQuery.current.data?.user?.lastName;

  onMount(() => {
    authQuery.current.refetch().then(() => {
      if (!assertUser()) {
        goto(resolve("/auth"));
        return;
      }

      if (!assertHasName() && page.url.pathname !== "/onboarding/you") {
        goto(resolve("/onboarding/you"));
      }

      const hasInvite =
        window.localStorage.getItem("reintersect::pendingInviteId") ?? page.state.inviteId;
      if (hasInvite) window.localStorage.setItem("reintersect::pendingInviteId", hasInvite);
      const correctUrl = hasInvite ? "/onboarding/join-workspace" : "/onboarding/workspace";
      if (!assertOrganization() && page.url.pathname !== correctUrl) {
        goto(resolve(correctUrl));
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

{@render children()}
