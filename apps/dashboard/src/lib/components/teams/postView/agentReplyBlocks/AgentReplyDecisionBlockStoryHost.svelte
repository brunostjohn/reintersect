<script lang="ts">
  import type { DecisionBlockStoryState } from "./decisionStoryFixtures";
  import { AgentBlockFrame } from "@reintersect/tiptap-svelte";
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import AgentReplyDecisionBlock from "./AgentReplyDecisionBlock.svelte";
  import { DECISION_BLOCK_STORY_RUN_ID, decisionBlockStoryView } from "./decisionStoryFixtures";

  interface Props {
    state: DecisionBlockStoryState;
    live?: boolean;
    askedByViewer?: boolean;
    narrow?: boolean;
  }

  const { state, live = true, askedByViewer = false, narrow = false }: Props = $props();

  setIsPhoneContext();
  setStoryZero((queryName, args) =>
    decisionBlockStoryView({ state, askedByViewer, queryName, args }),
  );
</script>

<Tooltip.Provider>
  <div
    class="bg-muted/50 p-4 [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]"
  >
    <div class={cn("max-w-full", narrow ? "w-[280px]" : "w-[620px]")}>
      <AgentBlockFrame kind="decision" id={DECISION_BLOCK_STORY_RUN_ID}>
        <AgentReplyDecisionBlock id={DECISION_BLOCK_STORY_RUN_ID} {live} />
      </AgentBlockFrame>
    </div>
  </div>
</Tooltip.Provider>
