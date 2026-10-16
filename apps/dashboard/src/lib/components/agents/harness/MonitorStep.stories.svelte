<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HarnessChainStory from "./HarnessChainStory.svelte";
  import HarnessStoryFrame from "./HarnessStoryFrame.svelte";
  import { FOREGROUND_MONITOR_PART, MONITOR_PART, MONITOR_TASKS } from "./monitorStepStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/Monitor step",
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const OUTPUT = { showOutput: () => undefined };

  const PARTS = [MONITOR_PART];

  const OPENED = [MONITOR_PART.toolCallId];
</script>

<Story name="Before its task row">
  <HarnessStoryFrame
    title="Before its task row"
    note="The step keeps its own wording, with the command as the subject, until the task row lands."
  >
    <HarnessChainStory parts={PARTS} active={false} />
  </HarnessStoryFrame>
</Story>

<Story name="Watching">
  <HarnessStoryFrame
    title="Watching"
    note="The task row is running and the turn is live: it names what it watches, counts up and pops in the newest event."
  >
    <HarnessChainStory parts={PARTS} active tasks={MONITOR_TASKS.running} navigation={OUTPUT} />
  </HarnessStoryFrame>
</Story>

<Story name="Foreground CI watch">
  <HarnessStoryFrame
    title="Foreground CI watch"
    note="A native shell command watching CI uses the same monitor row while the command stays open."
  >
    <HarnessChainStory
      parts={[FOREGROUND_MONITOR_PART]}
      active
      tasks={MONITOR_TASKS.running}
      navigation={OUTPUT}
      opened={OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Watching, opened">
  <HarnessStoryFrame
    title="Watching, opened"
    note="Opening the row shows the command it runs and, when the panel can show them, its events."
  >
    <HarnessChainStory
      parts={PARTS}
      active
      tasks={MONITOR_TASKS.running}
      navigation={OUTPUT}
      opened={OPENED}
    />
  </HarnessStoryFrame>
</Story>

<Story name="Still watching with no live turn">
  <HarnessStoryFrame
    title="Still watching with no live turn"
    note="The turn ended before the row settled. The clock stops at the last update."
  >
    <HarnessChainStory parts={PARTS} active={false} tasks={MONITOR_TASKS.stillRunning} />
  </HarnessStoryFrame>
</Story>

<Story name="Completed">
  <HarnessStoryFrame title="Completed" note="The watch script saw every check pass and exited.">
    <HarnessChainStory parts={PARTS} active={false} tasks={MONITOR_TASKS.completed} />
  </HarnessStoryFrame>
</Story>

<Story name="Failed">
  <HarnessStoryFrame
    title="Failed"
    note="The watch script exited with an error. The open row shows the row's reason under the command."
  >
    <HarnessChainStory parts={PARTS} active={false} tasks={MONITOR_TASKS.failed} opened={OPENED} />
  </HarnessStoryFrame>
</Story>

<Story name="Stopped">
  <HarnessStoryFrame
    title="Stopped"
    note="Stopped before it finished: by Stop, by the agent, or at the 30 minute limit."
  >
    <HarnessChainStory parts={PARTS} active={false} tasks={MONITOR_TASKS.cancelled} />
  </HarnessStoryFrame>
</Story>

<Story name="Lost with the sandbox">
  <HarnessStoryFrame
    title="Lost with the sandbox"
    note="The sandbox stopped while it watched, so the watch stopped too."
  >
    <HarnessChainStory parts={PARTS} active={false} tasks={MONITOR_TASKS.lost} />
  </HarnessStoryFrame>
</Story>

<Story name="Task rows loading">
  <HarnessStoryFrame
    title="Task rows loading"
    note="Until the rows arrive the step keeps its own wording and invents no state."
  >
    <HarnessChainStory parts={PARTS} active={false} tasks="loading" />
  </HarnessStoryFrame>
</Story>

<Story name="Task rows unavailable">
  <HarnessStoryFrame
    title="Task rows unavailable"
    note="The task query failed. The step reads exactly as it would without a row."
  >
    <HarnessChainStory parts={PARTS} active={false} tasks="error" />
  </HarnessStoryFrame>
</Story>

<Story name="Watching on a phone" globals={PHONE}>
  <HarnessStoryFrame
    title="Watching on a phone"
    note="The description wraps; the clock and the newest event stay readable."
  >
    <HarnessChainStory parts={PARTS} active tasks={MONITOR_TASKS.running} navigation={OUTPUT} />
  </HarnessStoryFrame>
</Story>
