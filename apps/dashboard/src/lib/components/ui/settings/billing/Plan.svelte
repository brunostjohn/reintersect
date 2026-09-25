<script lang="ts">
  import type { BillingPlanSubscription } from "$lib/trial";
  import { m } from "@reintersect/copy/messages";
  import Cartographer from "$lib/components/ui/settings/billing/planCards/Cartographer.svelte";
  import Partner from "$lib/components/ui/settings/billing/planCards/Partner.svelte";
  import Trial from "$lib/components/ui/settings/billing/planCards/Trial.svelte";
  import { isUnsubscribedActiveTrial } from "$lib/trial";
  import { PUBLIC_CARTOGRAPHER_ANNUAL_PRICE_ID } from "$env/static/public";

  interface Props {
    sub: BillingPlanSubscription;
  }

  const { sub }: Props = $props();

  const isCartographerPartner = $derived(sub?.plan === "cartographer_partner");
  const isCartographer = $derived(sub?.plan === "cartographer");
  const isUnsubscribedTrial = $derived(isUnsubscribedActiveTrial(sub));
  const isAnnual = $derived(
    sub?.priceId === PUBLIC_CARTOGRAPHER_ANNUAL_PRICE_ID || sub?.billingInterval === "year",
  );
</script>

{#if sub}
  <div class="flex flex-col gap-3">
    <p
      class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 data-[fs-error]:text-destructive"
    >
      {m.billing_plan_heading()}
    </p>

    {#if isUnsubscribedTrial}
      <Trial {sub} />
    {:else if isCartographerPartner}
      <Partner />
    {:else if isCartographer}
      <Cartographer {isAnnual} {sub} />
    {/if}
  </div>
{/if}
