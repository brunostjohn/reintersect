<script lang="ts">
  import { useCircleLanding } from "$lib/hooks";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();
  const landing = useCircleLanding();

  $effect(() => {
    flow.syncLandingPath(landing.path);
  });
</script>
