<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components";
  import Cancelling from "$lib/components/ui/settings/billing/Cancelling.svelte";
  import Manage from "$lib/components/ui/settings/billing/Manage.svelte";
  import PastDue from "$lib/components/ui/settings/billing/PastDue.svelte";
  import Plan from "$lib/components/ui/settings/billing/Plan.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const auth = useAuthContext();

  const subscriptionsQuery = useZeroQuery(() => queries.orgs.subscriptions());
  const sub = $derived(auth.activeSubscription);

  const isCartographerPartner = $derived(sub?.plan === "cartographer_partner");
  const pastDue = $derived(subscriptionsQuery.current?.status === "past_due");
  const statusFailed = $derived(
    Boolean(subscriptionsQuery.error) && subscriptionsQuery.current === undefined,
  );
</script>

<SettingsPageShell
  title={m.common_labels_billing()}
  description={m.billing_workspace_description()}
>
  <div class="space-y-8">
    {#if sub?.cancelAt || pastDue || statusFailed}
      <div class="space-y-2">
        {#if sub?.cancelAt}
          <Cancelling cancelWhen={new Date(sub.cancelAt).toLocaleDateString()} />
        {/if}
        {#if pastDue}
          <PastDue />
        {:else if statusFailed}
          <SettingsListError
            message={m.billing_payment_status_load_failed()}
            onretry={() => subscriptionsQuery.refetch()}
          />
        {/if}
      </div>
    {/if}

    {#if sub}
      <Plan {sub} />
    {/if}

    {#if !isCartographerPartner && sub?.stripeSubscriptionId}
      <Manage />
    {/if}
  </div>
</SettingsPageShell>
