<script lang="ts">
  import CartographerSignup from "$lib/components/ui/settings/billing/CartographerSignup.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((ts) => {
    ts.title = "Plan | Reintersect";
  });
</script>

<CartographerSignup
  cancelPath="/auth/no-subscription"
  successPath="/?subscribed=true"
  intro="You don't have an active subscription. To get you started, let's pick a plan."
  showWorkspaceSwitch
/>
