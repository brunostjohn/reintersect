<script lang="ts">
  import type { Snippet } from "svelte";
  import { Option } from "effect";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getOnboardingFlowId } from "$lib/analytics/onboardingFlow";
  import { auth } from "$lib/authClient";
  import { previewContinuation } from "$lib/components/agents/previewLink";
  import {
    connectInviteDestination,
    connectInviteFromUrl,
    followConnectInvite,
  } from "$lib/components/auth/connectInvite";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";
  import { getAuthRouteDecision } from "$lib/components/authGuard/decision";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { useTitleOverride } from "$lib/hooks";
  import { leaveAppForUrl } from "$lib/utils";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const authQuery = createAuthQuery();
  let redirectChecked = $state(false);

  const checkRedirect = async () => {
    try {
      const continueTo = previewContinuation(page.url.searchParams.get("preview"), page.url);

      if (page.url.pathname === "/auth" && continueTo) {
        const session = await auth.getSession({ query: { disableCookieCache: true } });

        if (session.data?.user.id) await leaveAppForUrl(continueTo);
        else redirectChecked = true;
        return;
      }

      const result = await authQuery.refetch();
      const connectInvite = Option.getOrUndefined(connectInviteFromUrl(page.url));
      const connectDestination = connectInviteDestination(result.data);

      if (page.url.pathname === "/auth" && connectInvite && connectDestination !== "sign_in") {
        await followConnectInvite({ token: connectInvite, destination: connectDestination });
        return;
      }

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
    class="flex h-full shrink-0 flex-col items-center overflow-y-auto bg-[linear-gradient(hsl(var(--background)),hsl(var(--background)))] desktop:bg-none p-6 md:p-10"
  >
    <div
      class="my-auto w-full shrink-0"
      class:max-w-sm={!(page.url.pathname === "/auth/no-subscription")}
    >
      {@render children()}
    </div>
  </div>
{:else}
  <AuthCheckLoading
    class="min-h-full !bg-transparent bg-[linear-gradient(hsl(var(--background)),hsl(var(--background)))] desktop:bg-none"
  />
{/if}
