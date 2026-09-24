<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { pendingAttachmentPreviews } from "$lib/components/agents/model";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import QueuePanelPlayground from "./QueuePanelPlayground.svelte";
  import {
    longQueueFixtures,
    longTodoFixtures,
    queuedFixture,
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

  const ATTACHMENT_MESSAGE_ID = "queued-attachments";

  const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0ea5e9"/><path d="M8 52 26 30l12 14 8-9 10 17z" fill="#e0f2fe"/></svg>`;

  const attachmentQueueFixtures = [
    {
      ...queuedFixture({
        id: ATTACHMENT_MESSAGE_ID,
        text: "Match the empty state to these screenshots and the attached brief.",
        position: "a0",
      }),
      attachmentIds: ["file-local-shot", "file-synced-shot", "file-brief"],
    },
    ...queueFixtures,
  ];

  const attachmentRows = [
    { id: "file-synced-shot", fileName: "empty-state.png", mimeType: "image/png" },
    { id: "file-brief", fileName: "brief.pdf", mimeType: "application/pdf" },
  ];
</script>

<script lang="ts">
  setStoryZero((queryName) =>
    queryName === "ai.queuedMessageAttachments"
      ? { current: attachmentRows, details: COMPLETE }
      : { current: undefined, details: UNKNOWN },
  );

  pendingAttachmentPreviews.hold(ATTACHMENT_MESSAGE_ID, [
    {
      fileUploadId: "file-local-shot",
      fileName: "mockup.svg",
      mimeType: "image/svg+xml",
      fileSize: PREVIEW_SVG.length,
      previewUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PREVIEW_SVG)}`,
    },
  ]);
</script>

<Story name="Queue only">
  <QueuePanelPlayground queueItems={queueFixtures} />
</Story>

<Story name="Queued attachments">
  <QueuePanelPlayground queueItems={attachmentQueueFixtures} />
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
