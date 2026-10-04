<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { AnchoredChatMessage, CallChatAnchors } from "./callChatSurface.svelte";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useAnchoredReactionSurface } from "$lib/components/textReactions/anchoredReactionSurface.svelte";
  import { useSelectionAnchor } from "$lib/components/textReactions/selectionAnchor.svelte";

  interface Props {
    message: AnchoredChatMessage;
    content: JSONContent;
    memoKey: string;
    anchors?: CallChatAnchors;
    class?: string;
  }

  const { message, content, memoKey, anchors, class: className }: Props = $props();

  const selectionAnchor = useSelectionAnchor();
  const circleWritable = useCircleWritable();

  const target = $derived(anchors?.targetFor(message) ?? null);
  const active = $derived(target !== null);
  const selected = $derived.by(() => {
    const current = anchors?.phoneSelection ?? null;

    return current !== null && target !== null && current.target.id === target.id ? current : null;
  });
  const quote = $derived(circleWritable.current ? selected?.target.actions.quote : undefined);

  const surface = useAnchoredReactionSurface(() => ({
    id: `chat-${message.id}`,
    groups: [],
    viewerKey: undefined,
    target,
  }));

  const replyWithSelection = () => {
    if (selected === null || selectionAnchor === undefined) return;

    quote?.(selectionAnchor.resolve(selected));
    selectionAnchor.clear();
    document.getSelection()?.removeAllRanges();
  };
</script>

<MaybeStaticContent
  {content}
  type="comments"
  config={READ_ONLY_RICH_TEXT_CONFIG}
  {memoKey}
  {@attach active ? surface.attachment : undefined}
  data-anchor-kind={active ? "callMessage" : undefined}
  data-anchor-id={active ? message.id : undefined}
  class={className}
/>

{#if selected !== null && quote}
  <div
    role="toolbar"
    tabindex="-1"
    aria-label={m.calls_panel_chat_selection_label()}
    class="-ml-2.5 flex items-center gap-0.5 pt-1"
    onmousedown={(event) => event.preventDefault()}
  >
    <button
      type="button"
      class="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
      onclick={replyWithSelection}
    >
      <ReplyIcon class="size-4 text-muted-foreground" aria-hidden="true" />
      {m.calls_panel_chat_selection_reply()}
    </button>
  </div>
{/if}
