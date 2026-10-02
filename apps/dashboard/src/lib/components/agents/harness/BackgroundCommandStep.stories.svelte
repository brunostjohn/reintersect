<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import { BACKGROUND_COMMAND_PARTS } from "./harnessStepStoryFixtures";
  import { BACKGROUND_COMMAND_TASK_STEPS as TASK_STEPS } from "./taskStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Background command step",
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const OUTPUT_AND_TERMINAL = { showOutput: () => undefined, attachTerminal: () => undefined };

  const SETTLED = [BACKGROUND_COMMAND_PARTS.settled];

  const SETTLED_OPENED = [BACKGROUND_COMMAND_PARTS.settled.toolCallId];
</script>

<Story name="Running">
  <HarnessStoryFrame title="Running" note="The command is being handed to the shell.">
    <HarnessChainStory parts={[BACKGROUND_COMMAND_PARTS.running]} active />
  </HarnessStoryFrame>
</Story>

<Story name="Settled">
  <HarnessStoryFrame
    title="Settled"
    note="From a captured Claude Code turn. Open the row for the full command and what it is for."
  >
    <HarnessChainStory parts={SETTLED} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Command loading">
  <HarnessStoryFrame
    title="Command loading"
    note="Opened on a finished turn before the full command arrived. The row stays shut and marked busy until it does."
  >
    <HarnessChainStory parts={SETTLED} active={false} detail="loading" opened={SETTLED_OPENED} />
  </HarnessStoryFrame>
</Story>

<Story name="Command unavailable">
  <HarnessStoryFrame
    title="Command unavailable"
    note="The full command could not load. A line under the row says so and offers to try again."
  >
    <HarnessChainStory parts={SETTLED} active={false} detail="error" opened={SETTLED_OPENED} />
  </HarnessStoryFrame>
</Story>

<Story name="Failed">
  <HarnessStoryFrame
    title="Failed"
    note="The shell could not start it. The open row shows the error under the command."
  >
    <HarnessChainStory parts={[BACKGROUND_COMMAND_PARTS.failed]} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Live, running">
  <HarnessStoryFrame
    title="Live, running"
    note="The task row is running and the turn is live: the clock counts up and the newest output line pops in."
  >
    <HarnessChainStory
      parts={[BACKGROUND_COMMAND_PARTS.running]}
      active
      tasks={TASK_STEPS.running.tasks}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, running with no live turn">
  <HarnessStoryFrame
    title="Running with no live turn"
    note="The turn ended before the row settled. The clock stops at the last update."
  >
    <HarnessChainStory parts={SETTLED} active={false} tasks={TASK_STEPS.stillRunning.tasks} />
  </HarnessStoryFrame>
</Story>

<Story name="Live, completed">
  <HarnessStoryFrame title="Completed" note="The command finished on its own after 40 seconds.">
    <HarnessChainStory parts={SETTLED} active={false} tasks={TASK_STEPS.completed.tasks} />
  </HarnessStoryFrame>
</Story>

<Story name="Live, failed">
  <HarnessStoryFrame
    title="Failed"
    note="It started, then exited with an error. The open row shows the row's reason."
  >
    <HarnessChainStory parts={SETTLED} active={false} tasks={TASK_STEPS.failed.tasks} />
  </HarnessStoryFrame>
</Story>

<Story name="Live, cancelled">
  <HarnessStoryFrame title="Cancelled" note="The command was stopped before it finished.">
    <HarnessChainStory parts={SETTLED} active={false} tasks={TASK_STEPS.cancelled.tasks} />
  </HarnessStoryFrame>
</Story>

<Story name="Live, lost with the sandbox">
  <HarnessStoryFrame
    title="Lost with the sandbox"
    note="The sandbox stopped while the command ran, so it stopped too."
  >
    <HarnessChainStory parts={SETTLED} active={false} tasks={TASK_STEPS.lost.tasks} />
  </HarnessStoryFrame>
</Story>

<Story name="Live, with output">
  <HarnessStoryFrame
    title="With output"
    note="When the side panel can show output, the open row offers it. A Claude Code background command has no terminal, so none is offered even though the panel could attach one."
  >
    <HarnessChainStory
      parts={[BACKGROUND_COMMAND_PARTS.running]}
      active
      tasks={TASK_STEPS.running.tasks}
      navigation={OUTPUT_AND_TERMINAL}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Live, task rows loading">
  <HarnessStoryFrame
    title="Task rows loading"
    note="Until the rows arrive the step keeps its own wording and invents no state."
  >
    <HarnessChainStory parts={SETTLED} active={false} tasks="loading" />
  </HarnessStoryFrame>
</Story>

<Story name="Live, task rows unavailable">
  <HarnessStoryFrame
    title="Task rows unavailable"
    note="The task query failed. The step reads exactly as it would without a row."
  >
    <HarnessChainStory parts={SETTLED} active={false} tasks="error" />
  </HarnessStoryFrame>
</Story>

<Story name="Live, running on a phone" globals={PHONE}>
  <HarnessStoryFrame
    title="Running on a phone"
    note="The command truncates first; the clock and the output line stay readable."
  >
    <HarnessChainStory
      parts={[BACKGROUND_COMMAND_PARTS.running]}
      active
      tasks={TASK_STEPS.running.tasks}
      navigation={OUTPUT_AND_TERMINAL}
    />
  </HarnessStoryFrame>
</Story>
