<script lang="ts">
  import type { Snippet } from "svelte";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { useTitleOverride } from "$lib/hooks";
  import { dev } from "$app/environment";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();

  const assertUser = () => !!authQuery.data?.user?.id;
  // @ts-expect-error - this exists
  const assertOrganization = () => !!authQuery.data?.session?.activeOrganizationId;
  const assertHasName = () =>
    // @ts-expect-error - this exists
    !!authQuery.data?.user?.firstName && !!authQuery.data?.user?.lastName;

  onMount(() => {
    authQuery.refetch().then(() => {
      console.log("authQuery", authQuery.data);
      if (!assertUser()) {
        if (dev) console.warn("no user, redirecting to auth");
        goto(resolve("/auth"));
        return;
      }

      if (!assertHasName() && page.url.pathname !== "/onboarding/you") {
        if (dev) console.warn("no name, redirecting to onboarding/you");
        goto(resolve("/onboarding/you"));
        return;
      }

      if (!assertHasName() && page.url.pathname === "/onboarding/you") {
        return;
      }

      const hasInvite =
        window.localStorage.getItem("reintersect::pendingInviteId") ?? page.state.inviteId;
      if (hasInvite) window.localStorage.setItem("reintersect::pendingInviteId", hasInvite);
      const correctUrl = hasInvite ? "/onboarding/join-workspace" : "/onboarding/workspace";
      if (!assertOrganization() && page.url.pathname !== correctUrl) {
        if (dev) console.warn("no organization, redirecting to", correctUrl);
        goto(resolve(correctUrl));
        return;
      }

      if (!assertOrganization() && page.url.pathname === correctUrl) {
        return;
      }

      if (dev) console.warn("redirecting to /");
      goto(resolve("/"));
    });
  });

  const titleStore = useTitleOverride();
</script>

<svelte:head>
  <title>{titleStore.title}</title>
</svelte:head>

{@render children()}
