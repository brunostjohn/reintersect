<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Option, pipe, Record } from "effect";
  import SlackGlyph from "./SlackGlyph.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    itemId: string;
    class?: string;
  }

  const { itemId, class: className }: Props = $props();

  const viewer = useViewerContent();

  const channel = $derived(
    pipe(
      Option.fromNullable(viewer),
      Option.flatMap(({ resources }) => Record.get(resources.slack, itemId)),
      Option.map(({ originChannelName }) => originChannelName),
      Option.getOrUndefined,
    ),
  );
</script>

{#if channel}
  <p
    class={cn(
      "flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground",
      className,
    )}
    data-testid="connect-viewer-slack"
  >
    <SlackGlyph class="size-3.5 shrink-0" />
    <span class="min-w-0 truncate">{m.connect_viewer_slack_origin({ channel })}</span>
  </p>
{/if}
