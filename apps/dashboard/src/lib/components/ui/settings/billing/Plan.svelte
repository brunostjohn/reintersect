<script lang="ts">
  import { PUBLIC_CARTOGRAPHER_ANNUAL_PRICE_ID } from "$env/static/public";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { Cartographer, Partner } from "./planCards";

  const auth = useAuthContext();

  const sub = $derived(auth.activeSubscription);

  const isCartographerPartner = $derived(sub?.plan === "cartographer_partner");
  const isCartographer = $derived(sub?.plan === "cartographer");
  const isAnnual = $derived(sub?.priceId === PUBLIC_CARTOGRAPHER_ANNUAL_PRICE_ID);
</script>

{#if sub}
  <div class="flex flex-col gap-3">
    <p
      class="data-[fs-error]:text-destructive text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
    >
      Your plan.
    </p>

    {#if isCartographerPartner}
      <Partner />
    {:else if isCartographer}
      <Cartographer {isAnnual} {sub} />
    {/if}
  </div>
{/if}
