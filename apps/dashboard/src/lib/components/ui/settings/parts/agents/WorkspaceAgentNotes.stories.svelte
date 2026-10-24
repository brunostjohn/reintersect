<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { WORKSPACE_NOTE_ACTIVE_CAP } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import NotepadStoryProvider from "$lib/components/circleAgentNotepad/NotepadStoryProvider.svelte";
  import {
    STORY_NOTEPAD_CIRCLES,
    STORY_WORKSPACE_NOTES,
    storyCircleNotes,
    storyWorkspaceCrowdNotes,
  } from "$lib/components/circleAgentNotepad/notepadStoryFixtures";
  import WorkspaceAgentNotes from "./WorkspaceAgentNotes.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace agent notes",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const NOTES = [...storyCircleNotes(STORY_NOTEPAD_CIRCLES.launch), ...STORY_WORKSPACE_NOTES];
  const WORKSPACE_ROWS = 6;
  const CROWD_NOTES = storyWorkspaceCrowdNotes(WORKSPACE_NOTE_ACTIVE_CAP);
  const OLDEST_CROWD_NOTE = `cstorycrowdnote${WORKSPACE_NOTE_ACTIVE_CAP - 1}`;

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const mountedNotes = (canvasElement: HTMLElement) =>
    canvasElement.ownerDocument.querySelectorAll("[data-workspace-agent-notes] [data-vrow-key]");

  const listsWorkspaceNotesOnly = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(mountedNotes(canvasElement)).toHaveLength(WORKSPACE_ROWS));
    await expect(
      canvas.getByRole("heading", { name: m.circle_agent_notepad_notes_title() }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("list", { name: m.circle_agent_notepad_notes_title() }),
    ).toBeVisible();
    await expect(canvasElement.querySelector('[data-notepad-note="cstorynotepricing"]')).toBeNull();
    await expect(canvas.queryByText(m.circle_agent_notepad_note_audience_workspace())).toBeNull();
    await expect(
      canvas.getAllByRole("button", { name: m.circle_agent_notepad_note_options() })[0],
    ).toBeVisible();
  };

  const deletesWithoutConfirming = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);

    await waitFor(() => expect(mountedNotes(canvasElement)).toHaveLength(WORKSPACE_ROWS));
    await userEvent.click(
      within(canvasElement).getAllByRole("button", {
        name: m.circle_agent_notepad_note_options(),
      })[0],
    );
    await userEvent.click(
      await body.findByRole("menuitem", { name: m.circle_agent_notepad_note_delete() }),
    );
    await waitFor(() => expect(mountedNotes(canvasElement)).toHaveLength(WORKSPACE_ROWS - 1));
  };

  const pagesAsItScrolls = async ({ canvasElement }: PlayContext) => {
    const main = canvasElement.ownerDocument.querySelector("main");

    await waitFor(() => expect(mountedNotes(canvasElement).length).toBeGreaterThan(0));
    await expect(mountedNotes(canvasElement).length).toBeLessThan(WORKSPACE_NOTE_ACTIVE_CAP);
    await waitFor(
      () => {
        main?.scrollTo({ top: main.scrollHeight });
        expect(
          canvasElement.ownerDocument.querySelector(`[data-vrow-key="${OLDEST_CROWD_NOTE}"]`),
        ).not.toBeNull();
      },
      { timeout: 10_000 },
    );
    await expect(mountedNotes(canvasElement).length).toBeLessThan(WORKSPACE_NOTE_ACTIVE_CAP);
  };

  const showsEmpty = async ({ canvasElement }: PlayContext) => {
    await expect(
      await within(canvasElement).findByText(m.circle_agent_notepad_notes_empty_workspace()),
    ).toBeVisible();
  };

  const showsSkeleton = async ({ canvasElement }: PlayContext) => {
    await expect(
      await within(canvasElement).findByRole("status", {
        name: m.circle_agent_notepad_loading_label(),
      }),
    ).toBeVisible();
  };

  const offersRetry = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.circle_agent_notepad_notes_load_failed())).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.common_actions_try_again() })).toBeVisible();
  };
</script>

<Story name="Populated, dark" play={listsWorkspaceNotesOnly}>
  <NotepadStoryProvider notes={NOTES}><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Populated, light" play={listsWorkspaceNotesOnly}>
  <NotepadStoryProvider theme="light" notes={NOTES}><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="At the workspace cap, virtualized, dark" play={pagesAsItScrolls}>
  <NotepadStoryProvider notes={CROWD_NOTES}><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="At the workspace cap, virtualized, light">
  <NotepadStoryProvider theme="light" notes={CROWD_NOTES}>
    <WorkspaceAgentNotes />
  </NotepadStoryProvider>
</Story>

<Story name="No workspace notes yet, dark" play={showsEmpty}>
  <NotepadStoryProvider notes={storyCircleNotes(STORY_NOTEPAD_CIRCLES.billing).slice(0, 3)}>
    <WorkspaceAgentNotes />
  </NotepadStoryProvider>
</Story>

<Story name="No workspace notes yet, light" play={showsEmpty}>
  <NotepadStoryProvider theme="light"><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Loading, dark" play={showsSkeleton}>
  <NotepadStoryProvider notes="loading"><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Loading, light" play={showsSkeleton}>
  <NotepadStoryProvider theme="light" notes="loading"><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Failed to load, dark" play={offersRetry}>
  <NotepadStoryProvider notes="error"><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Failed to load, light" play={offersRetry}>
  <NotepadStoryProvider theme="light" notes="error"><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Deletes a note without confirming, dark" play={deletesWithoutConfirming}>
  <NotepadStoryProvider notes={NOTES}><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>

<Story name="Phone, dark" globals={PHONE}>
  <NotepadStoryProvider notes={NOTES}><WorkspaceAgentNotes /></NotepadStoryProvider>
</Story>
