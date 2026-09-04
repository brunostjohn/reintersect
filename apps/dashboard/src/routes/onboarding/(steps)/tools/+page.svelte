<script lang="ts">
  import { ToolsStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Connect your tools | Reintersect";
  });
</script>

<ToolsStep />
