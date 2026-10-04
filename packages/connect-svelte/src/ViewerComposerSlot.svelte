<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import SlackGlyph from "./SlackGlyph.svelte";

  interface Props {
    slack: boolean;
  }

  const { slack }: Props = $props();
</script>

<div
  class="flex items-center gap-3 rounded-3xl border border-dashed border-border px-4 py-3.5"
  data-testid="connect-viewer-composer-slot"
>
  <span
    class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
    aria-hidden="true"
  >
    {#if slack}
      <SlackGlyph class="size-4" />
    {:else}
      <ReintersectMark class="h-4 w-auto" />
    {/if}
  </span>
  <p class="min-w-0 text-pretty text-sm text-muted-foreground">
    {slack ? m.connect_viewer_composer_slack() : m.connect_viewer_composer()}
  </p>
</div>
