<script lang="ts">
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import CustomEmojiManager from "./CustomEmojiManager.svelte";
</script>

<SettingsPageShell title="Emoji" description="Add custom emoji for everyone in your workspace.">
  <CustomEmojiManager emojiScope={{ kind: "workspace" }} />
</SettingsPageShell>
