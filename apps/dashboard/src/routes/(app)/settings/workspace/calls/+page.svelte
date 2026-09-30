<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { WorkspaceCallsSettings } from "$lib/components/ui/settings/parts/calls";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_calls_page_title();
  });
</script>

<WorkspaceCallsSettings />
