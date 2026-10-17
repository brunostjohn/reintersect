<script lang="ts">
  import type { ChatStoryState } from "./chatStoryFixtures";
  import { AgentBlockFallback, AgentBlockFrame } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import AgentReplyChatBlock from "./AgentReplyChatBlock.svelte";
  import { CHAT_STORY_ID, chatStoryView } from "./chatStoryFixtures";

  interface Props {
    state: ChatStoryState;
    live?: boolean;
    narrow?: boolean;
    viewerMemberId?: string;
  }

  const { state, live = true, narrow = false, viewerMemberId = "member-story" }: Props = $props();

  const now = Date.now();
  const noOp = () => undefined;
  const view = () => chatStoryView({ state, now });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    get context() {
      return { memberId: viewerMemberId, orgId: "organization-story", userId: "user-story" };
    },
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: noOp }),
    },
    destroyView: noOp,
    materialize: () => ({
      get current() {
        return view().current;
      },
      get details() {
        return view().details;
      },
      destroy: noOp,
      updateTTL: noOp,
    }),
    mutate: noOp,
  });
</script>

<div
  class="bg-muted/50 p-4 text-foreground [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-rule:color-mix(in_srgb,theme(colors.card.foreground)_10%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]"
>
  <div class={cn("max-w-full", narrow ? "w-[343px]" : "w-[620px]")}>
    <AgentBlockFrame kind="chat" id={CHAT_STORY_ID}>
      {#if state === "fallback"}
        <AgentBlockFallback kind="chat" />
      {:else}
        <AgentReplyChatBlock id={CHAT_STORY_ID} {live} />
      {/if}
    </AgentBlockFrame>
  </div>
</div>
