<script module lang="ts">
  import type { Attachment } from "svelte/attachments";

  type SkeletonStoryMode = "skeleton" | "messages" | "overlay";

  const MODES: ReadonlyArray<SkeletonStoryMode> = ["skeleton", "messages", "overlay"];

  const MODE_LABEL: Record<SkeletonStoryMode, string> = {
    skeleton: "Skeleton",
    messages: "Messages",
    overlay: "Both, skeleton on top",
  };

  const END_INSET_PX = 72;

  const CONTROL_CLASS =
    "rounded-full border border-border/70 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground";

  const stayAtEnd: Attachment<HTMLElement> = (scroller) => {
    const toEnd = () => {
      scroller.scrollTop = scroller.scrollHeight;
    };
    const observer = new ResizeObserver(toEnd);

    observer.observe(scroller);
    if (scroller.lastElementChild !== null) observer.observe(scroller.lastElementChild);

    return () => observer.disconnect();
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import ChatStoryRows from "$lib/components/circleChat/chat/ChatStoryRows.svelte";
  import { CHAT_SCROLLER_CLASS } from "$lib/components/circleChat/chat/chatScroller.svelte";
  import ChatListSkeleton from "./ChatListSkeleton.svelte";
  import { SKELETON_STORY_ROWS, SKELETON_STORY_STARTS } from "./chatListSkeletonFixtures";

  interface Props {
    mode?: SkeletonStoryMode;
    theme?: StoryTheme;
  }

  const { mode: initialMode = "skeleton", theme }: Props = $props();

  let mode = $state(untrack(() => initialMode));
</script>

<ChatStoryProvider {theme} width="main">
  <div class="flex flex-wrap items-center gap-2" data-skeleton-story-controls="">
    {#each MODES as option (option)}
      <button
        type="button"
        class={CONTROL_CLASS}
        aria-pressed={mode === option}
        data-skeleton-story-mode={option}
        onclick={() => (mode = option)}
      >
        {MODE_LABEL[option]}
      </button>
    {/each}
  </div>

  <div
    class="relative h-[min(640px,75vh)] overflow-hidden rounded-lg border border-border/70"
    data-skeleton-story-stage={mode}
  >
    <div
      {@attach stayAtEnd}
      class={cn(CHAT_SCROLLER_CLASS, "bottom-0", mode === "skeleton" && "invisible")}
      data-skeleton-story-layer="messages"
    >
      <div class="flex-grow"></div>
      <div class="relative mx-auto w-full max-w-3xl" style:padding-bottom="{END_INSET_PX}px">
        <ChatStoryRows rows={SKELETON_STORY_ROWS} starts={SKELETON_STORY_STARTS} />
      </div>
    </div>

    <div
      class={cn(
        CHAT_SCROLLER_CLASS,
        "pointer-events-none bottom-0",
        mode === "messages" && "invisible",
        mode === "overlay" && "opacity-50",
      )}
      data-skeleton-story-layer="skeleton"
    >
      <div class="flex-grow"></div>
      <div class="relative mx-auto w-full max-w-3xl">
        <ChatListSkeleton variant="circle" endInset={END_INSET_PX} />
      </div>
    </div>
  </div>
</ChatStoryProvider>
