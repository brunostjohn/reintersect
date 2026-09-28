<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();
  const slackImport = useZeroQuery(() =>
    flow.includeSlack && flow.flow === "owner" ? queries.slackImports.current({}) : undefined,
  );

  $effect(() => {
    flow.syncSlackImport({ invitedCount: slackImport.current?.invitedCount ?? 0 });
  });
</script>
