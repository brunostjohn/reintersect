<script lang="ts">
  // import { eden } from "$lib/backendClient";
  // import { Logomark } from "$lib/components";

  import { m } from "@reintersect/copy/messages";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";

  // const billingQuery = eden.organisation.billing.get.createQuery();
</script>

<SettingPartContainer
  title={m.common_labels_billing()}
  description={m.billing_workspace_description()}
>
  <!-- <p class="text-muted-foreground text-xs font-semibold uppercase">Your plan</p> -->
  <!-- {#if $billingQuery.data === null} -->
  <div class="flex w-fit flex-col items-start gap-2 rounded-md border border-muted bg-card p-4">
    <p class="text-xl font-semibold">{m.billing_workspace_free_plan_title()}</p>
    <p class="text-xs text-muted-foreground">
      {m.billing_workspace_free_plan_description()}
    </p>
  </div>
  <!-- {/if} -->
</SettingPartContainer>
