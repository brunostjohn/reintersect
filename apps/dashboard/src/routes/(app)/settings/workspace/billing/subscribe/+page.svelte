<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import CartographerSignup from "$lib/components/ui/settings/billing/CartographerSignup.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((ts) => {
    ts.title = m.billing_subscribe_page_title();
  });
</script>

<AdminOnlyWorkspaceSettings>
  <div class="pt-8 md:pt-12">
    <CartographerSignup
      cancelPath="/settings/workspace/billing/subscribe"
      successPath="/settings/workspace/billing?subscribed=true"
      intro={m.billing_subscribe_intro()}
    />
  </div>
</AdminOnlyWorkspaceSettings>
