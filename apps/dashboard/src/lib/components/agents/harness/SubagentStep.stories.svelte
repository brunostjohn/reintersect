<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import { SUBAGENT_PARTS } from "./harnessStepStoryFixtures";
  import { SUBAGENT_TASK_STEPS } from "./taskStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Subagent step",
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const OPEN_IN_PANEL = { openSubagent: () => undefined };

  const SETTLED_OPENED = [SUBAGENT_PARTS.settled.toolCallId];
</script>

<Story name="Running">
  <HarnessStoryFrame
    title="Running"
    note="A subagent at work on its brief. Open the row to read what it was asked."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.running]} active />
  </HarnessStoryFrame>
</Story>

<Story name="Settled">
  <HarnessStoryFrame
    title="Settled"
    note="Open the row for the brief and the result, each clamped behind the fade and scrollable."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.settled]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Brief loading">
  <HarnessStoryFrame
    title="Brief loading"
    note="The row was opened on a finished turn before its brief and result arrived. It stays shut and marked busy instead of opening onto nothing."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.settled]}
      active={false}
      detail="loading"
      opened={SETTLED_OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Brief unavailable">
  <HarnessStoryFrame
    title="Brief unavailable"
    note="The brief and result could not load. A line under the row says so and offers to try again."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.settled]}
      active={false}
      detail="error"
      opened={SETTLED_OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Started in the background">
  <HarnessStoryFrame
    title="Started in the background"
    note="A background subagent from a captured Claude Code turn. The call returns as soon as it starts, so there is no result yet."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.background]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Failed">
  <HarnessStoryFrame
    title="Failed"
    note="The subagent stopped with an error, which the open row shows under the brief."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.failed]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Without a description">
  <HarnessStoryFrame
    title="Without a description"
    note="Nothing to name yet: the row falls back to a plain sentence and has nothing to open."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.undescribed]} active />
  </HarnessStoryFrame>
</Story>

<Story name="Live, running">
  <HarnessStoryFrame
    title="Live, running"
    note="The task row is running and the turn is live: the clock counts up and the latest activity pops in as it changes."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.running]}
      active
      tasks={SUBAGENT_TASK_STEPS.running.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, running with no live turn">
  <HarnessStoryFrame
    title="Running with no live turn"
    note="The turn ended but the row has not settled yet. The clock stops at the last update and the row says it is still running."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.background]}
      active={false}
      tasks={SUBAGENT_TASK_STEPS.stillRunning.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, completed">
  <HarnessStoryFrame
    title="Completed"
    note="A background subagent returns at once, so its result comes from the task row. Open the row to read it."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.background]}
      active={false}
      tasks={SUBAGENT_TASK_STEPS.completed.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, failed">
  <HarnessStoryFrame
    title="Failed"
    note="The row failed after the call had already returned. The row's reason shows under the brief."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.background]}
      active={false}
      tasks={SUBAGENT_TASK_STEPS.failed.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, cancelled">
  <HarnessStoryFrame title="Cancelled" note="The subagent was stopped before it finished.">
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.background]}
      active={false}
      tasks={SUBAGENT_TASK_STEPS.cancelled.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, lost with the sandbox">
  <HarnessStoryFrame
    title="Lost with the sandbox"
    note="The sandbox stopped under a 40 minute run, so the work stopped with it."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.background]}
      active={false}
      tasks={SUBAGENT_TASK_STEPS.lost.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, with Open">
  <HarnessStoryFrame
    title="With Open"
    note="When the side panel can open a subagent, the open row offers it. Without that, the button is not there at all."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.background]}
      active={false}
      tasks={SUBAGENT_TASK_STEPS.completed.tasks}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, task rows loading">
  <HarnessStoryFrame
    title="Task rows loading"
    note="Until the rows arrive the step keeps its own wording and invents no state."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.background]} active={false} tasks="loading" />
  </HarnessStoryFrame>
</Story>

<Story name="Live, task rows unavailable">
  <HarnessStoryFrame
    title="Task rows unavailable"
    note="The task query failed. The step reads exactly as it would without a row."
  >
    <HarnessChainStory parts={[SUBAGENT_PARTS.background]} active={false} tasks="error" />
  </HarnessStoryFrame>
</Story>

<Story name="Live, running on a phone" globals={PHONE}>
  <HarnessStoryFrame
    title="Running on a phone"
    note="The label truncates first; the clock and the activity line stay readable."
  >
    <HarnessChainStory
      parts={[SUBAGENT_PARTS.running]}
      active
      tasks={SUBAGENT_TASK_STEPS.running.tasks}
      navigation={OPEN_IN_PANEL}
    />
  </HarnessStoryFrame>
</Story>
