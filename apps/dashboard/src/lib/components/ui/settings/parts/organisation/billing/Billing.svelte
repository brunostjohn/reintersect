<script lang="ts">
  // import { eden } from "$lib/backendClient";
  // import { Logomark } from "$lib/components";

  import SettingPartContainer from "../../../SettingPartContainer.svelte";

  // const billingQuery = eden.organisation.billing.get.createQuery();
</script>

<SettingPartContainer
  title="Billing"
  description="Manage your workspace's plan, payment methods, invoices, and more."
>
  <!-- <p class="text-muted-foreground text-xs font-semibold uppercase">Your plan</p> -->
  <!-- {#if $billingQuery.data === null} -->
  <div class="border-muted bg-card flex w-fit flex-col items-start gap-2 rounded-md border p-4">
    <p class="text-xl font-semibold">Free</p>
    <p class="text-muted-foreground text-xs">
      You're currently on the free plan. Upgrade to Reintersect Pro to get more features.
    </p>
  </div>
  <!-- {/if} -->
</SettingPartContainer>
