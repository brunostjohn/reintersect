<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Option, pipe } from "effect";
  import ChatPeerGlyph from "./ChatPeerGlyph.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { viewerChatContext } from "./viewerResources";

  interface Props {
    itemId: string;
    class?: string;
  }

  const { itemId, class: className }: Props = $props();

  const ORIGIN_LINES: {
    readonly [P in ConnectChatProvider]: (inputs: { channel: string }) => string;
  } = {
    slack: m.connect_viewer_slack_origin,
    discord: m.connect_viewer_discord_origin,
  };

  const viewer = useViewerContent();

  const origin = $derived(
    pipe(
      Option.fromNullable(viewer),
      Option.flatMap(({ resources }) => viewerChatContext(resources, itemId)),
      Option.map(({ provider, originChannelName }) => ({
        provider,
        line: ORIGIN_LINES[provider]({ channel: originChannelName }),
      })),
      Option.getOrUndefined,
    ),
  );
</script>

{#if origin}
  <p
    class={cn(
      "flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground",
      className,
    )}
    data-testid="connect-viewer-chat-origin"
  >
    <ChatPeerGlyph provider={origin.provider} class="size-3.5 shrink-0" />
    <span class="min-w-0 truncate">{origin.line}</span>
  </p>
{/if}
