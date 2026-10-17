<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { RunStoryAsker, RunStoryOrigin, RunStoryState } from "./runStoryFixtures";
  import { AgentBlockFrame } from "@reintersect/tiptap-svelte";
  import { cn, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import AgentReplyRunBlock from "./AgentReplyRunBlock.svelte";
  import { RUN_STORY_ID, runStoryView } from "./runStoryFixtures";
  import { RUN_WAITING_STORY_CONNECTIONS_VIEW } from "./runWaitingStoryFixtures";

  interface Props {
    state: RunStoryState;
    live?: boolean;
    narrow?: boolean;
    agent?: ConversationType;
    origin?: RunStoryOrigin;
    asker?: RunStoryAsker;
  }

  const { state, live = true, narrow = false, agent, origin, asker }: Props = $props();

  const now = Date.now();
  const queryClient = new QueryClient();

  setStoryZero((queryName) =>
    queryName === "mcpConnections.mine"
      ? RUN_WAITING_STORY_CONNECTIONS_VIEW
      : runStoryView({ state, now, agent, origin, asker }),
  );
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <div
      class="bg-muted/50 p-4 [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]"
    >
      <div class={cn("max-w-full", narrow ? "w-[280px]" : "w-[620px]")}>
        <AgentBlockFrame kind="run" id={RUN_STORY_ID} bordered={false}>
          <AgentReplyRunBlock id={RUN_STORY_ID} {live} />
        </AgentBlockFrame>
      </div>
    </div>
  </Tooltip.Provider>
</QueryClientProvider>
