<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { WorkspaceEmojiSettings } from "$lib/components/ui/settings/parts/emoji";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.settings_workspace_emoji_page_title();
  });
</script>

<WorkspaceEmojiSettings />
