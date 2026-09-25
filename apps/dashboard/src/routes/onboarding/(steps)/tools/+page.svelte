<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ToolsStep } from "$lib/components/onboarding";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.onboarding_tools_page_title();
  });
</script>

<ToolsStep />
