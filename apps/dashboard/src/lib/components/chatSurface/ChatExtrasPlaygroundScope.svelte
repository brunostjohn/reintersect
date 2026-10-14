<script lang="ts">
  import type { Snippet } from "svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { provideChatExtras } from "./chatExtras.svelte";

  interface Props {
    now: number;
    children: Snippet;
  }

  const { now, children }: Props = $props();

  const interaction = useChatInteraction();

  provideChatExtras({ surface: interaction.surface, now: () => now });
</script>

{@render children()}
