<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import NotepadRowPlayground from "./NotepadRowPlayground.svelte";
  import NotepadStoryProvider from "./NotepadStoryProvider.svelte";
  import {
    STORY_NOTEPAD_CIRCLES,
    STORY_NOTEPAD_PEOPLE,
    storyCircleNotes,
    storyNote,
  } from "./notepadStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle agent/Note row",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const NOTES = [
    ...storyCircleNotes(STORY_NOTEPAD_CIRCLES.launch),
    storyNote({
      id: "cstorynotebare",
      kind: "fact",
      text: "Design reviews happen on Thursdays.",
      circle: STORY_NOTEPAD_CIRCLES.design,
      minutesAgo: 30,
    }),
    storyNote({
      id: "cstorynotelong",
      kind: "watching",
      text: "Customers keep asking whether annual plans can be paid by invoice. Sales says yes for anything over twenty seats, finance wants a purchase order first, and nobody has written the rule down anywhere a new teammate would find it. Worth settling before the pricing page goes live, because the FAQ promises card payments only and that will be wrong for the biggest accounts.",
      circle: STORY_NOTEPAD_CIRCLES.billing,
      minutesAgo: 300,
      askedBy: STORY_NOTEPAD_PEOPLE.ava,
      untilDays: 30,
      anchorPostId: "cstorypostwebhooks",
    }),
  ];

  const actions = () => ({
    onStartEdit: fn(),
    onCancelEdit: fn(),
    onSave: fn(),
    onDelete: fn(),
  });

  const menuAlwaysVisible = async ({ canvasElement }: PlayContext) => {
    const trigger = await within(canvasElement).findByRole("button", {
      name: m.circle_agent_notepad_note_options(),
    });

    await expect(trigger).toBeVisible();
    await expect(getComputedStyle(trigger).opacity).toBe("1");
  };

  const showsSource = async ({ canvasElement }: PlayContext) => {
    const link = await within(canvasElement).findByRole("link", {
      name: /Pricing page copy for the launch/,
    });

    await expect(link.getAttribute("href")).toBe("/circles/launch/conversation/cstorypostpricing");
  };

  const reservesSourceLine = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-notepad-note-source]")).not.toBeNull(),
    );
    await expect(within(canvasElement).queryByRole("link")).toBeNull();
  };

  const dropsAudienceTag = async ({ canvasElement }: PlayContext) => {
    await within(canvasElement).findByText(
      m.circle_agent_notepad_note_edited_by({ name: "Ava Chen" }),
    );
    await expect(
      within(canvasElement).queryByText(m.circle_agent_notepad_note_audience_workspace()),
    ).toBeNull();
  };

  const opensMenu = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: m.circle_agent_notepad_note_options(),
      }),
    );
    await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
      name: m.circle_agent_notepad_note_delete(),
    });
  };

  const opensOnRightClick = async ({ canvasElement }: PlayContext) => {
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-notepad-note]");

      expect(found).not.toBeNull();

      return found as HTMLElement;
    });

    await userEvent.pointer({ keys: "[MouseRight]", target: row });

    const menu = within(canvasElement.ownerDocument.body);

    await menu.findByRole("menuitem", { name: m.circle_agent_notepad_note_edit() });
    await menu.findByRole("menuitem", { name: m.circle_agent_notepad_note_delete() });
  };
</script>

<Story name="Anchored to a conversation, dark" play={showsSource}>
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotepricing" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Anchored to a conversation, light" play={menuAlwaysVisible}>
  <NotepadStoryProvider theme="light" notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotepricing" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Asked by someone, until a date, dark">
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotewebhooks" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Instruction, dark">
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotedeploys" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Edited by a member, whole workspace, light">
  <NotepadStoryProvider theme="light" notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotedate" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Bare note, nothing extra, dark">
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotebare" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Long note, dark">
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotelong" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="In workspace settings, no audience tag, light" play={dropsAudienceTag}>
  <NotepadStoryProvider theme="light" notes={NOTES}>
    <NotepadRowPlayground
      kind="note"
      id="cstorynotedate"
      place="workspace"
      actions={actions()}
      onStop={fn()}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Source still loading, line reserved, dark" play={reservesSourceLine}>
  <NotepadStoryProvider notes={NOTES} sources="loading">
    <NotepadRowPlayground kind="note" id="cstorynotepricing" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Source unavailable, dark">
  <NotepadStoryProvider notes={NOTES} sources="missing">
    <NotepadRowPlayground kind="note" id="cstorynotepricing" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Editing, dark">
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground
      kind="note"
      id="cstorynotewebhooks"
      editing
      actions={actions()}
      onStop={fn()}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Menu open, dark" play={opensMenu}>
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotewebhooks" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Right-click opens the same menu, dark" play={opensOnRightClick}>
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground kind="note" id="cstorynotewebhooks" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>

<Story name="Busy, menu disabled, dark">
  <NotepadStoryProvider notes={NOTES}>
    <NotepadRowPlayground
      kind="note"
      id="cstorynotebare"
      pending
      actions={actions()}
      onStop={fn()}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Loading renders nothing, dark">
  <NotepadStoryProvider notes="loading">
    <NotepadRowPlayground kind="note" id="cstorynotebare" actions={actions()} onStop={fn()} />
  </NotepadStoryProvider>
</Story>
