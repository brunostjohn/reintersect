<script lang="ts">
  import type { VideoReactionSource } from "@reintersect/ui/video-player";

  interface Props {
    activeEmojis: ReadonlySet<string>;
    onReact: (emoji: string, source: VideoReactionSource) => void;
  }

  const { activeEmojis, onReact }: Props = $props();
</script>

<button
  type="button"
  aria-pressed={activeEmojis.has("❤️")}
  onclick={() => onReact("❤️", "overlay_quick")}
>
  ❤️
</button>
