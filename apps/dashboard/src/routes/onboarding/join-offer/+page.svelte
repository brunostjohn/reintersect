<script lang="ts">
  import type { AuthGuardData } from "$lib/components/authGuard/types";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { AuthCheckLoading } from "$lib/components";
  import { createAuthQuery } from "$lib/components/authQuery";
  import { JoinOfferCard } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  const authQuery = createAuthQuery();

  const authData: AuthGuardData | undefined = $derived(authQuery.data);
  const offer = $derived(authData?.domainJoinOffer ?? null);
  const email = $derived(authData?.user?.email ?? "");

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_join_workspace_page_title();
  });

  $effect(() => {
    if (authQuery.isPending || offer) return;

    void goto(resolve("/"));
  });
</script>

{#if authQuery.isPending}
  <AuthCheckLoading class="min-h-full" />
{:else if offer}
  <JoinOfferCard {offer} {email} />
{/if}
