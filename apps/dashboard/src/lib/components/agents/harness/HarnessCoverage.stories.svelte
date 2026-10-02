<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainStep from "$lib/components/agents/parts/ChainStep.svelte";
  import PartActivity from "$lib/components/agents/parts/PartActivity.svelte";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import {
    CLAUDE_MAPPED_RAW,
    CLAUDE_QUIET_RAW,
    CODEX_READS_RAW,
    STOPPED_RAW,
  } from "./harnessCoverageFixtures";
  import { RUN_CARD_LABELS } from "./harnessRunCardFixtures";
  import { BOOKKEEPING_PARTS, SUBAGENT_PARTS, TOOL_PARTS } from "./harnessStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Chain coverage",
    parameters: { layout: "fullscreen" },
  });

  const DETAILED_TURN = [...CLAUDE_MAPPED_RAW, SUBAGENT_PARTS.settled, TOOL_PARTS.mcp];

  const OPENED_STEPS = [
    "toolu_fetch_1",
    "toolu_exit_plan",
    "toolu_monitor_1",
    SUBAGENT_PARTS.settled.toolCallId,
    TOOL_PARTS.mcp.toolCallId,
  ];
</script>

<Story name="Quiet bookkeeping">
  <HarnessStoryFrame
    title="Quiet bookkeeping"
    note="A Claude Code turn with a tool search, a task output poll, a read of the task's output file, plan mode, an MCP resource listing and a task stop. None of them gets a row. The three reads still group, and the todo updates sit after the group instead of splitting it."
  >
    <HarnessChainStory parts={CLAUDE_QUIET_RAW} active />
  </HarnessStoryFrame>
</Story>

<Story name="Only bookkeeping">
  <HarnessStoryFrame
    title="Only bookkeeping"
    note="A turn that only searched for tools, polled a task and stopped it. Every step is quiet, so the chain has no rows to show."
  >
    <HarnessChainStory parts={BOOKKEEPING_PARTS} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Claude Code tools on our rows">
  <HarnessStoryFrame
    title="Claude Code tools on our rows"
    note="WebFetch as our page read, a skill, a notebook edit as a file edit, a proposed plan, a monitor and the task list as the todo step."
  >
    <HarnessChainStory parts={CLAUDE_MAPPED_RAW} active />
  </HarnessStoryFrame>
</Story>

<Story name="Finished turn">
  <HarnessStoryFrame
    title="Finished turn"
    note="The same tools once the turn is over. Every row reads from its preview; opening one fills in the summary or the plan from its detail."
  >
    <HarnessChainStory parts={CLAUDE_MAPPED_RAW} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Details loading">
  <HarnessStoryFrame
    title="Details loading"
    note="A finished turn opened while its details are still on the way. The page read, the plan, the subagent and the tool stay shut and marked busy. The monitor's preview holds everything it shows, so it opens at once."
  >
    <HarnessChainStory
      parts={DETAILED_TURN}
      active={false}
      detail="loading"
      opened={OPENED_STEPS}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Details unavailable">
  <HarnessStoryFrame
    title="Details unavailable"
    note="The same turn when the details cannot load. Each row that needed one gets a line under it that says so and offers to try again."
  >
    <HarnessChainStory parts={DETAILED_TURN} active={false} detail="error" opened={OPENED_STEPS} />
  </HarnessStoryFrame>
</Story>

<Story name="Codex reads and plan">
  <HarnessStoryFrame
    title="Codex reads and plan"
    note="Codex's update_plan as the todo step. sed and nl read as file reads, rg and ls as one exploration row, including the search Codex reported itself and one with no matches. The test run and the cat that writes a file stay commands."
  >
    <HarnessChainStory parts={CODEX_READS_RAW} active />
  </HarnessStoryFrame>
</Story>

<Story name="Stopped turn">
  <HarnessStoryFrame
    title="Stopped turn"
    note="The member stopped the turn while six tools were out. Every row says it stopped, and the shell command uses our own stopped wording."
  >
    <HarnessChainStory parts={STOPPED_RAW} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Same tools, still running">
  <HarnessStoryFrame
    title="Same tools, still running"
    note="The same six tools while the turn is live. They keep their running wording."
  >
    <HarnessChainStory parts={STOPPED_RAW} active />
  </HarnessStoryFrame>
</Story>

<Story name="Run card labels">
  <HarnessStoryFrame
    title="Run card labels"
    note="What a run card says when each of these steps is the newest finished one. None of them falls back to the generic working line."
  >
    {#each RUN_CARD_LABELS as { tool, activity }, index (tool)}
      {#if activity}
        <div data-run-card-label={tool}>
          <ChainStep isLast={index === RUN_CARD_LABELS.length - 1}>
            <PartActivity {activity} shimmer={false} />
          </ChainStep>
        </div>
      {/if}
    {/each}
  </HarnessStoryFrame>
</Story>
