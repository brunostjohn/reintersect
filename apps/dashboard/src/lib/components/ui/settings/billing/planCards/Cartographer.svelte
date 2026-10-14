<script lang="ts">
  import type { BillingPlanSubscription } from "$lib/trial";
  import Telescope from "@lucide/svelte/icons/telescope";
  import { m } from "@reintersect/copy/messages";
  import { Card } from "@reintersect/ui";
  import { LightPillar } from "$lib/components/ui/settings/billing/planCards/lightPillar";

  interface Props {
    isAnnual: boolean;
    sub: BillingPlanSubscription;
  }

  const { isAnnual, sub }: Props = $props();

  const price = $derived(isAnnual ? 288 : 30);

  const cancelled = $derived(!!sub.cancelAt);
  const nextBillingDate = $derived(
    sub.periodEnd ? new Date(sub.periodEnd).toLocaleDateString() : null,
  );
  const cancelWhen = $derived(sub.cancelAt ? new Date(sub.cancelAt).toLocaleDateString() : null);

  const billingText = $derived.by(() => {
    if (!cancelled && nextBillingDate) {
      return isAnnual
        ? m.billing_plan_cartographer_billed_annually_next_date({ nextBillingDate })
        : m.billing_plan_cartographer_billed_monthly_next_date({ nextBillingDate });
    }

    if (cancelled && cancelWhen) {
      return isAnnual
        ? m.billing_plan_cartographer_billed_annually_canceling({ cancelWhen })
        : m.billing_plan_cartographer_billed_monthly_canceling({ cancelWhen });
    }

    return isAnnual
      ? m.billing_plan_cartographer_billed_annually()
      : m.billing_plan_cartographer_billed_monthly();
  });
</script>

<Card.Root
  class="dark relative overflow-hidden rounded-xl light:border-0 light:shadow-lg light:ring-1 light:ring-black/10"
>
  <LightPillar pillarRotation={50} topColor="#9068F7" bottomColor="#9068F7" />
  <Card.Header>
    <Card.Title class="flex items-center gap-2">
      <Telescope />{m.billing_plan_cartographer_title()}
    </Card.Title>
    <Card.Description class="max-w-[70%]">
      {m.billing_plan_cartographer_description()}
    </Card.Description>
  </Card.Header>
  <Card.Content>
    <p>
      <sup class="text-2xl font-semibold">$</sup><span class="text-5xl font-bold">{price}</span
      ><span class="text-sm">{m.billing_plan_per_seat()}</span>
    </p>
  </Card.Content>
  <Card.Footer> <p class="text-sm text-primary/50">{billingText}</p> </Card.Footer>
</Card.Root>
