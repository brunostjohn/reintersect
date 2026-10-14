<script lang="ts">
  import DividerLine from "$lib/components/circleChat/primitives/DividerLine.svelte";
  import { formatChatDay } from "./chatGrouping";

  interface Props {
    at: number;
    now?: number;
    gutter?: boolean;
  }

  const { at, now, gutter = true }: Props = $props();

  const label = $derived(formatChatDay({ at, now: now ?? Date.now() }));
</script>

<DividerLine {gutter} data-chat-day="">
  <p class="shrink-0 font-medium text-muted-foreground">{label}</p>
</DividerLine>
