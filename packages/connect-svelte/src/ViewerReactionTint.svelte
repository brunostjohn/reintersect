<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ViewerReactionColour } from "./types";
  import {
    colourMapBackgroundStyle,
    colourMapEdgeColour,
    useEmojiColour,
  } from "@reintersect/ui/useEmojiColour";
  import { Match } from "effect";

  interface Props {
    colour: ViewerReactionColour;
  }

  const { colour }: Props = $props();

  const unicodeColour = useEmojiColour(() => ({
    emoji: Match.valueTags(colour, { unicode: ({ emoji }) => emoji, custom: () => "" }),
  }));

  const background = $derived(
    Match.valueTags(colour, {
      unicode: () => unicodeColour.backgroundStyle,
      custom: ({ colourMap }) => colourMapBackgroundStyle(colourMap),
    }),
  );
  const edge = $derived(
    Match.valueTags(colour, {
      unicode: () => unicodeColour.edgeColour,
      custom: ({ colourMap }) => colourMapEdgeColour(colourMap),
    }),
  );

  const paintEdge: Attachment<HTMLElement> = (node) => {
    if (edge !== undefined) node.style.setProperty("--emoji-edge", edge);
  };

  const paintTint: Attachment<HTMLElement> = (node) => {
    if (background !== "") node.style.cssText = background;
  };
</script>

<span class="viewer-reaction-glass" aria-hidden="true" {@attach paintEdge}>
  <span class="viewer-reaction-tint" {@attach paintTint}></span>
</span>
