<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { onMount } from "svelte";
  import { clearPendingConnectInvite } from "$lib/components/auth/connectInvite";
  import { PlanStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  onMount(clearPendingConnectInvite);

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_plan_page_title();
  });
</script>

<PlanStep />
