<script module lang="ts">
  const VEIL_SKELETON_DELAY_MS = 120;
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui";
  import { DelayedShow } from "@reintersect/zero-virtual-list";
  import ChatListSkeleton from "$lib/components/chatSurface/ChatListSkeleton.svelte";
  import { CHAT_SCROLLER_CLASS } from "./chatScroller.svelte";

  interface Props {
    inset: number;
    endInset: number;
  }

  const { inset, endInset }: Props = $props();
</script>

<div
  class={cn(CHAT_SCROLLER_CLASS, "pointer-events-none")}
  style:bottom="{inset}px"
  aria-hidden="true"
  data-stream-cards-veil=""
>
  <div class="flex-grow"></div>
  <div class="relative mx-auto w-full max-w-3xl">
    <DelayedShow delayMs={VEIL_SKELETON_DELAY_MS}>
      <ChatListSkeleton variant="circle" {endInset} />
    </DelayedShow>
  </div>
</div>
