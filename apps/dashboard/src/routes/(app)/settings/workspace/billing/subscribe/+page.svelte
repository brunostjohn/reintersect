<script lang="ts">
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import CartographerSignup from "$lib/components/ui/settings/billing/CartographerSignup.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((ts) => {
    ts.title = "Start subscription | Reintersect";
  });
</script>

<AdminOnlyWorkspaceSettings>
  <div class="pt-8 md:pt-12">
    <CartographerSignup
      cancelPath="/settings/workspace/billing/subscribe"
      successPath="/settings/workspace/billing?subscribed=true"
      intro="Your workspace trial is still active. Pick a plan now to keep access when the trial ends."
    />
  </div>
</AdminOnlyWorkspaceSettings>
