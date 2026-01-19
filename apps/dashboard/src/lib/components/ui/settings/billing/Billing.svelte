<script lang="ts">
  import SettingPartContainer from "$lib/components/ui/settings/SettingPartContainer.svelte";
  import Plan from "./Plan.svelte";
  import Manage from "./Manage.svelte";
  import { useAuthContext } from "$lib/components";

  const auth = useAuthContext();

  const sub = $derived(auth.activeSubscription);

  const isCartographerPartner = $derived(sub?.plan === "cartographer_partner");
</script>

<SettingPartContainer
  title="Billing"
  description="Manage your payment methods, invoices, and more."
>
  <Plan />
  {#if !isCartographerPartner}
    <Manage />
  {/if}
</SettingPartContainer>
