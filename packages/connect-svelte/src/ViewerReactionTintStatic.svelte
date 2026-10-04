<script lang="ts">
  import type { ViewerReactionColour } from "./types";
  import { colourMapBackgroundStyle, colourMapEdgeColour } from "@reintersect/ui/useEmojiColour";
  import { Match } from "effect";
  import { emojiColourMapOf } from "./reactionColourMaps";

  interface Props {
    colour: ViewerReactionColour;
  }

  const { colour }: Props = $props();

  const colourMap = $derived(
    Match.valueTags(colour, {
      unicode: ({ emoji }) => emojiColourMapOf(emoji),
      custom: ({ colourMap: custom }) => custom,
    }),
  );
</script>

<span
  class="viewer-reaction-glass"
  aria-hidden="true"
  style:--emoji-edge={colourMapEdgeColour(colourMap)}
>
  <span class="viewer-reaction-tint" style={colourMapBackgroundStyle(colourMap)}></span>
</span>
