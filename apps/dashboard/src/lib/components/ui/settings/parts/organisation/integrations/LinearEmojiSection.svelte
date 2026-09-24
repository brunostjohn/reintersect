<script lang="ts">
  import LinearEmojiRow from "./LinearEmojiRow.svelte";
  import { useLinearEmoji } from "./useLinearEmoji.svelte";

  const emoji = useLinearEmoji();
</script>

<LinearEmojiRow
  status={emoji.status}
  provisionedBefore={emoji.provisionedBefore}
  provisioning={emoji.provisioning}
  onprovision={emoji.provision}
/>
