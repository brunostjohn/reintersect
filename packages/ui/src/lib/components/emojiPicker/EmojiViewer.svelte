<script lang="ts">
  import type { Emoji, Skin } from "./types";

  interface Props {
    id: string;
    skin: Skin;
    emoji: Emoji;
  }

  const { id, skin, emoji }: Props = $props();
</script>
