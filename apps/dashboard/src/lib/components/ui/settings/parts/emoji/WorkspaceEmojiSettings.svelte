<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import CustomEmojiManager from "./CustomEmojiManager.svelte";
</script>

<SettingsPageShell
  title={m.common_labels_emoji()}
  description={m.settings_workspace_emoji_page_description()}
>
  <CustomEmojiManager emojiScope={{ kind: "workspace" }} />
</SettingsPageShell>
