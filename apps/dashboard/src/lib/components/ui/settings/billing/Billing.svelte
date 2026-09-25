<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components";
  import Cancelling from "$lib/components/ui/settings/billing/Cancelling.svelte";
  import Manage from "$lib/components/ui/settings/billing/Manage.svelte";
  import PastDue from "$lib/components/ui/settings/billing/PastDue.svelte";
  import Plan from "$lib/components/ui/settings/billing/Plan.svelte";
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const auth = useAuthContext();

  const subscriptionsQuery = useZeroQuery(() => queries.orgs.subscriptions());
  const sub = $derived(auth.activeSubscription);

  const isCartographerPartner = $derived(sub?.plan === "cartographer_partner");
</script>

<SettingPartContainer
  title={m.common_labels_billing()}
  description={m.billing_manage_description()}
>
  {#if sub?.cancelAt}
    <Cancelling cancelWhen={new Date(sub.cancelAt).toLocaleDateString()} />
  {/if}
  {#if subscriptionsQuery.current?.status === "past_due"}
    <PastDue />
  {/if}
  {#if sub}
    <Plan {sub} />
  {/if}
  {#if !isCartographerPartner && sub?.stripeSubscriptionId}
    <Manage />
  {/if}
</SettingPartContainer>
