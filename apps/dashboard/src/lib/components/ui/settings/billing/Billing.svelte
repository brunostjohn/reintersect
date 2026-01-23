<script lang="ts">
  import { useAuthContext } from "$lib/components";

  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import Plan from "./Plan.svelte";
  import Manage from "./Manage.svelte";
  import PastDue from "./PastDue.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import Cancelling from "./Cancelling.svelte";

  const auth = useAuthContext();

  const sub = $derived(auth.activeSubscription);

  const isCartographerPartner = $derived(sub?.plan === "cartographer_partner");

  const subscriptionsQuery = useZeroQuery((ctx) =>
    queries.orgs.subscriptions({ orgId: ctx.orgId, memberId: ctx.memberId })
  );
</script>

<SettingPartContainer
  title="Billing"
  description="Manage your payment methods, invoices, and more."
>
  {#if sub?.cancelAt}
    <Cancelling cancelWhen={new Date(sub.cancelAt!).toLocaleDateString()} />
  {/if}
  {#if subscriptionsQuery.current?.status === "past_due"}
    <PastDue />
  {/if}
  <Plan />
  {#if !isCartographerPartner}
    <Manage />
  {/if}
</SettingPartContainer>
