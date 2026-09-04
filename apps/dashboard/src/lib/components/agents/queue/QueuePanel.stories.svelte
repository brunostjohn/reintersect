<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import QueuePanelPlayground from "./QueuePanelPlayground.svelte";
  import {
    longQueueFixtures,
    longTodoFixtures,
    queueFixtures,
    sendingQueueFixtures,
    todoFixtures,
  } from "./queuePanelFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Queue Panel",
    parameters: {
      layout: "fullscreen",
    },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Queue only">
  <QueuePanelPlayground queueItems={queueFixtures} />
</Story>

<Story name="Todos only">
  <QueuePanelPlayground todos={todoFixtures} />
</Story>

<Story name="Queue and todos">
  <QueuePanelPlayground queueItems={queueFixtures} todos={todoFixtures} />
</Story>

<Story name="Over transcript content">
  <QueuePanelPlayground queueItems={queueFixtures} todos={todoFixtures} backdrop />
</Story>

<Story name="Shared conversation">
  <QueuePanelPlayground queueItems={queueFixtures} todos={todoFixtures} showAvatars />
</Story>

<Story name="Sending a row">
  <QueuePanelPlayground queueItems={sendingQueueFixtures} />
</Story>

<Story name="Sending in a shared conversation">
  <QueuePanelPlayground queueItems={sendingQueueFixtures} todos={todoFixtures} showAvatars />
</Story>

<Story name="Slow reorder">
  <QueuePanelPlayground queueItems={queueFixtures} settle={{ delayMs: 300, outcome: "apply" }} />
</Story>

<Story name="Rejected reorder">
  <QueuePanelPlayground queueItems={queueFixtures} settle={{ delayMs: 300, outcome: "reject" }} />
</Story>

<Story name="Pending row">
  <QueuePanelPlayground queueItems={queueFixtures} pendingIds={["queued-2"]} />
</Story>

<Story name="Paused after stop">
  <QueuePanelPlayground queueItems={queueFixtures} pauseReason="stopped" turnActive={false} />
</Story>

<Story name="Paused after an error">
  <QueuePanelPlayground queueItems={queueFixtures} pauseReason="error" turnActive={false} />
</Story>

<Story name="Paused with both sections">
  <QueuePanelPlayground
    queueItems={queueFixtures}
    todos={todoFixtures}
    pauseReason="error"
    turnActive={false}
  />
</Story>

<Story name="Long queue">
  <QueuePanelPlayground queueItems={longQueueFixtures} showAvatars />
</Story>

<Story name="Long todo list">
  <QueuePanelPlayground todos={longTodoFixtures} />
</Story>

<Story name="Todos settled">
  <QueuePanelPlayground
    todos={todoFixtures.map((todo) =>
      todo.status === "in_progress" ? { ...todo, status: "completed" as const } : todo,
    )}
    turnActive={false}
  />
</Story>

<Story name="Phone" globals={phoneViewport}>
  <QueuePanelPlayground queueItems={queueFixtures} todos={todoFixtures} compact />
</Story>

<Story name="Phone queue only" globals={phoneViewport}>
  <QueuePanelPlayground queueItems={queueFixtures} compact />
</Story>
