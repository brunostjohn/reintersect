<script lang="ts">
  import { WorkspaceEmojiSettings } from "$lib/components/ui/settings/parts/emoji";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace Emoji | Settings | Reintersect";
  });
</script>

<WorkspaceEmojiSettings />
