<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import CartographerSignup from "$lib/components/ui/settings/billing/CartographerSignup.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((ts) => {
    ts.title = m.auth_no_subscription_page_title();
  });
</script>

<CartographerSignup
  cancelPath="/auth/no-subscription"
  successPath="/?subscribed=true"
  intro={m.auth_no_subscription_intro()}
  showWorkspaceSwitch
/>
