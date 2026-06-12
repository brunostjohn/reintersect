<script lang="ts">
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";
  import { getOnboardingRouteDecision } from "$lib/components/authGuard/decision";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { useTitleOverride } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();
  let redirectChecked = $state(false);

  const getPendingInviteId = () => {
    const inviteId = localStorage.getItem("reintersect::pendingInviteId");
    const stateInviteId = page.state.inviteId;
    return inviteId ?? (typeof stateInviteId === "string" ? stateInviteId : undefined);
  };

  const checkRedirect = async () => {
    try {
      const result = await authQuery.refetch();
      const decision = getOnboardingRouteDecision(
        result.data,
        page.url.pathname,
        getPendingInviteId(),
      );
      if (decision.inviteId)
        localStorage.setItem("reintersect::pendingInviteId", decision.inviteId);

      if (decision.status === "ready") {
        redirectChecked = true;
        return;
      }

      await goto(resolve(decision.targetPath));
      if (decision.targetPath.startsWith("/onboarding/")) redirectChecked = true;
    } catch {
      await goto(resolve("/auth"));
    }
  };

  onMount(() => {
    void checkRedirect();
  });

  const titleStore = useTitleOverride();
</script>

<svelte:head> <title>{titleStore.title}</title> </svelte:head>

<div class="fixed inset-x-0 top-0 z-50 hidden h-10 desktop:block desktop:drag"></div>

{#if redirectChecked}
  {@render children()}
{:else}
  <AuthCheckLoading class="min-h-svh" />
{/if}
