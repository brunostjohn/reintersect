<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import { SUBAGENT_GROUP_TURNS } from "./harnessStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Subagent group",
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const OPEN_IN_PANEL = { openSubagent: () => undefined };
</script>

<Story name="Two subagents">
  <HarnessStoryFrame
    title="Two subagents"
    note="Two subagents in a row fold into one step. Open it for each of them."
  >
    <HarnessChainStory {...SUBAGENT_GROUP_TURNS.two} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Twelve subagents">
  <HarnessStoryFrame
    title="Twelve subagents"
    note="Nine still running, three done. The count rolls as each one settles, and the open list holds all twelve with their own clocks."
  >
    <HarnessChainStory {...SUBAGENT_GROUP_TURNS.twelve} active navigation={OPEN_IN_PANEL} />
  </HarnessStoryFrame>
</Story>

<Story name="Mixed states">
  <HarnessStoryFrame
    title="Mixed states"
    note="One done, one running, one failed, one lost with the sandbox and one stopped. The row counts what is running and notes what did not finish."
  >
    <HarnessChainStory {...SUBAGENT_GROUP_TURNS.mixed} active navigation={OPEN_IN_PANEL} />
  </HarnessStoryFrame>
</Story>

<Story name="Running with no live turn">
  <HarnessStoryFrame
    title="Running with no live turn"
    note="The turn ended while two rows still say running: nothing shimmers and the row says they are still running."
  >
    <HarnessChainStory {...SUBAGENT_GROUP_TURNS.stillRunning} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Briefs loading">
  <HarnessStoryFrame
    title="Briefs loading"
    note="A finished turn whose briefs have not arrived. The group opens at once; open a subagent inside it and it waits shut and marked busy until its own brief lands."
  >
    <HarnessChainStory {...SUBAGENT_GROUP_TURNS.two} active={false} detail="loading" />
  </HarnessStoryFrame>
</Story>

<Story name="Without task rows">
  <HarnessStoryFrame
    title="Without task rows"
    note="Before the rows land, each subagent reads from its own step. Background subagents that were only launched count as started, never as ran."
  >
    <HarnessChainStory parts={SUBAGENT_GROUP_TURNS.withoutRows.parts} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Task rows loading">
  <HarnessStoryFrame
    title="Task rows loading"
    note="The group waits on nothing: it reads the steps until the rows arrive."
  >
    <HarnessChainStory
      parts={SUBAGENT_GROUP_TURNS.withoutRows.parts}
      active={false}
      tasks="loading"
    />
  </HarnessStoryFrame>
</Story>

<Story name="Mixed states on a phone" globals={PHONE}>
  <HarnessStoryFrame
    title="Mixed states on a phone"
    note="The count and the note stay on one line; the label truncates before them."
  >
    <HarnessChainStory {...SUBAGENT_GROUP_TURNS.mixed} active navigation={OPEN_IN_PANEL} />
  </HarnessStoryFrame>
</Story>
