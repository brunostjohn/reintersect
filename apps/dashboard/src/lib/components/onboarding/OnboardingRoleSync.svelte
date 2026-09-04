<script lang="ts">
  import { useOrgPermissions } from "$lib/hooks";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();
  const permissions = useOrgPermissions();

  $effect(() => {
    flow.syncRole(permissions.role, permissions.query.complete);
  });
</script>
