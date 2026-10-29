<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import StoryDocumentPlayground from "./StoryDocumentPlayground.svelte";
  import StoryDocumentProviders from "./StoryDocumentProviders.svelte";
  import StoryRunBar from "./StoryRunBar.svelte";
  import {
    DOCUMENT_NOW,
    documentRun,
    EXPIRED_RUN_FINISHED_AT,
    RUN_DOCUMENT,
    STEERED_PASSAGE,
  } from "./storyDocumentFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Document/Run bar",
    component: StoryRunBar,
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };

  const APPLIED = [documentRun()];

  const CONFLICT = [documentRun({ state: "undoConflict", undoRequestedAt: DOCUMENT_NOW - 5000 })];

  const EXPIRED = [
    documentRun({ finishedAt: EXPIRED_RUN_FINISHED_AT, createdAt: EXPIRED_RUN_FINISHED_AT - 9000 }),
  ];

  const SETTLED = [documentRun({ settledAt: DOCUMENT_NOW - 1000 })];

  const WRITING = [documentRun({ state: "streaming", finishedAt: null })];

  const STEER_FAILED = [
    documentRun({
      id: "run-steer",
      kind: "steer",
      state: "failed",
      anchor: STEERED_PASSAGE,
      segmentBlockIds: [],
      createdAt: DOCUMENT_NOW - 6000,
      finishedAt: DOCUMENT_NOW - 2000,
    }),
  ];

  const RETRY_REFUSED = [
    documentRun(),
    documentRun({
      id: "run-launch-retry",
      state: "failed",
      retryOfRunId: "run-launch",
      segmentBlockIds: [],
      createdAt: DOCUMENT_NOW - 6000,
      finishedAt: DOCUMENT_NOW - 2000,
    }),
  ];

  const bar = (canvasElement: HTMLElement) => canvasElement.querySelector("[data-story-run-bar]");

  const bars = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-run-bar]").length;
</script>

<Story
  name="Applied"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByRole("button", { name: m.common_actions_undo() })).toBeVisible(),
    );
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: m.common_actions_try_again() })).toBeVisible(),
    );
  }}
>
  <StoryDocumentProviders runs={APPLIED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={APPLIED} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Undo conflict"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByText(m.stories_document_run_undo_conflict())).toBeVisible(),
    );
    await expect(canvas.queryByRole("button", { name: m.common_actions_undo() })).toBeNull();
  }}
>
  <StoryDocumentProviders runs={CONFLICT}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={CONFLICT} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Steer failed"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText(m.stories_document_run_failed())).toBeVisible());
    await expect(
      canvas.getByRole("button", { name: m.common_actions_try_again() }),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: m.common_actions_undo() })).toBeNull();
    await expect(bar(canvasElement)?.getAttribute("data-story-run-bar")).toBe("failed");
  }}
>
  <StoryDocumentProviders runs={STEER_FAILED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={STEER_FAILED} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Try again refused"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText(m.stories_document_run_failed())).toBeVisible());
    await expect(bars(canvasElement)).toBe(1);
    await expect(bar(canvasElement)?.getAttribute("data-story-run-bar")).toBe("refused");
    await expect(canvas.queryByRole("button", { name: m.common_actions_try_again() })).toBeNull();
    await expect(canvas.queryByRole("button", { name: m.common_actions_undo() })).toBeNull();
  }}
>
  <StoryDocumentProviders runs={RETRY_REFUSED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={RETRY_REFUSED} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Gone after 15 minutes"
  play={async ({ canvasElement }) => {
    await expect(bar(canvasElement)).toBeNull();
  }}
>
  <StoryDocumentProviders runs={EXPIRED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={EXPIRED} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Gone once settled"
  play={async ({ canvasElement }) => {
    await expect(bar(canvasElement)).toBeNull();
  }}
>
  <StoryDocumentProviders runs={SETTLED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={SETTLED} />
  </StoryDocumentProviders>
</Story>

<Story
  name="Still writing"
  play={async ({ canvasElement }) => {
    await expect(bar(canvasElement)).toBeNull();
  }}
>
  <StoryDocumentProviders runs={WRITING}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={WRITING} />
  </StoryDocumentProviders>
</Story>

<Story name="No runs">
  <StoryDocumentProviders>
    <StoryDocumentPlayground content={RUN_DOCUMENT} />
  </StoryDocumentProviders>
</Story>

<Story name="Applied, light" parameters={LIGHT}>
  <StoryDocumentProviders runs={APPLIED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={APPLIED} />
  </StoryDocumentProviders>
</Story>

<Story name="Undo conflict, light" parameters={LIGHT}>
  <StoryDocumentProviders runs={CONFLICT}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={CONFLICT} />
  </StoryDocumentProviders>
</Story>

<Story name="Steer failed, light" parameters={LIGHT}>
  <StoryDocumentProviders runs={STEER_FAILED}>
    <StoryDocumentPlayground content={RUN_DOCUMENT} runs={STEER_FAILED} />
  </StoryDocumentProviders>
</Story>
