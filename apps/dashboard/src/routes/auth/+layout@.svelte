<script lang="ts">
  import type { Snippet } from "svelte";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getOnboardingFlowId } from "$lib/analytics/onboardingFlow";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";
  import { getAuthRouteDecision } from "$lib/components/authGuard/decision";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { useTitleOverride } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();
  let redirectChecked = $state(false);

  const checkRedirect = async () => {
    try {
      const result = await authQuery.refetch();
      const decision = getAuthRouteDecision(result.data, page.url.pathname);

      if (decision.status === "redirect") await goto(resolve(decision.targetPath));
      else redirectChecked = true;
    } catch {
      redirectChecked = true;
    }
  };

  onMount(() => {
    getOnboardingFlowId();
    void checkRedirect();
  });

  const titleStore = useTitleOverride();
</script>

<svelte:head> <title>{titleStore.title}</title> </svelte:head>

{#if redirectChecked}
  <div
    class="flex min-h-svh flex-col items-center justify-center gap-6 bg-background desktop:bg-transparent p-6 md:p-10"
  >
    <div class="w-full" class:max-w-sm={!(page.url.pathname === "/auth/no-subscription")}>
      {@render children()}
    </div>
  </div>
{:else}
  <AuthCheckLoading class="min-h-svh" />
{/if}
