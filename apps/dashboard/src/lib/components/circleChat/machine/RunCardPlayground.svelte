<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { RunStoryState } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
  import { setAgentBlockAdapter } from "@reintersect/tiptap-svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import AgentReplyChatBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyChatBlock.svelte";
  import AgentReplyDecisionBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte";
  import { runStoryView } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
  import MachineStoryRows from "./MachineStoryRows.svelte";
  import { MACHINE_STORY_TEAM, MACHINE_STORY_VIEWER } from "./machineStoryFixtures";
  import { RUN_ROWS } from "./proactiveStoryFixtures";
  import RunBlockStoryBody from "./RunBlockStoryBody.svelte";

  interface Props {
    run?: RunStoryState;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { run = "running", theme, width = "main" }: Props = $props();

  const now = Date.now();

  setAgentBlockAdapter({
    Run: RunBlockStoryBody,
    Decision: AgentReplyDecisionBlock,
    Chat: AgentReplyChatBlock,
  });

  const viewFor = (queryName: string | undefined): StoryZeroView =>
    queryName === "ai.executionPreview"
      ? runStoryView({ state: run, now })
      : { current: undefined, details: COMPLETE };
</script>

<ChatStoryProvider
  {viewFor}
  memberId={MACHINE_STORY_VIEWER}
  team={MACHINE_STORY_TEAM}
  {theme}
  {width}
>
  <div
    class="mx-auto w-full max-w-3xl overflow-hidden rounded-lg border border-border/70 pt-2"
    data-run-card-story={run}
  >
    <MachineStoryRows rows={RUN_ROWS} />
  </div>
</ChatStoryProvider>
