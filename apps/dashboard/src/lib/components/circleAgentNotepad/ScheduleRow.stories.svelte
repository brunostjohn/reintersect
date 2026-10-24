<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import NotepadRowPlayground from "./NotepadRowPlayground.svelte";
  import NotepadStoryProvider from "./NotepadStoryProvider.svelte";
  import {
    STORY_NOTEPAD_CIRCLES,
    storyCircleRoutines,
    storyCircleWatches,
  } from "./notepadStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle agent/Schedule row",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const ROUTINES = storyCircleRoutines(STORY_NOTEPAD_CIRCLES.launch);
  const WATCHES = storyCircleWatches(STORY_NOTEPAD_CIRCLES.billing);
  const BILLING_ID = STORY_NOTEPAD_CIRCLES.billing.id;

  const NOTE_ACTIONS = {
    onStartEdit: fn(),
    onCancelEdit: fn(),
    onSave: fn(),
    onDelete: fn(),
  };

  const onStop = fn();

  const stops = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: m.circle_agent_notepad_stop_routine(),
      }),
    );
    await expect(onStop).toHaveBeenCalled();
  };

  const hidesStop = async ({ canvasElement }: PlayContext) => {
    await within(canvasElement).findByText("Share what shipped this week");
    await expect(
      within(canvasElement).queryByRole("button", {
        name: m.circle_agent_notepad_stop_routine(),
      }),
    ).toBeNull();
  };

  const showsPause = async ({ canvasElement }: PlayContext) => {
    await within(canvasElement).findByText(m.circle_agent_notepad_routine_paused());
  };

  const showsFormerMember = async ({ canvasElement }: PlayContext) => {
    await within(canvasElement).findByText(m.circle_agent_notepad_set_up_by_former());
  };

  const showsNoMatches = async ({ canvasElement }: PlayContext) => {
    await within(canvasElement).findByText(m.circle_agent_notepad_watch_never());
  };
</script>

<Story name="Weekly routine in another time zone, dark" play={stops}>
  <NotepadStoryProvider routines={ROUTINES}>
    <NotepadRowPlayground
      kind="routine"
      id="cstoryroutineshipped"
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Weekday routine, former member, light" play={showsFormerMember}>
  <NotepadStoryProvider theme="light" routines={ROUTINES}>
    <NotepadRowPlayground
      kind="routine"
      id="cstoryroutinestandup"
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Monthly routine, paused, dark" play={showsPause}>
  <NotepadStoryProvider routines={ROUTINES}>
    <NotepadRowPlayground
      kind="routine"
      id="cstoryroutinemetrics"
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Watch with a recent match, dark">
  <NotepadStoryProvider watches={WATCHES}>
    <NotepadRowPlayground
      kind="watch"
      id="cstorywatchbilling"
      teamId={BILLING_ID}
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Watch with no matches yet, light" play={showsNoMatches}>
  <NotepadStoryProvider theme="light" watches={WATCHES}>
    <NotepadRowPlayground
      kind="watch"
      id="cstorywatchchurn"
      teamId={BILLING_ID}
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Stopping, button disabled, dark">
  <NotepadStoryProvider routines={ROUTINES}>
    <NotepadRowPlayground
      kind="routine"
      id="cstoryroutineshipped"
      pending
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Viewer can't stop it, dark" play={hidesStop}>
  <NotepadStoryProvider
    routines={ROUTINES}
    workspaceRole="member"
    circleRole="member"
    joined={false}
  >
    <NotepadRowPlayground
      kind="routine"
      id="cstoryroutineshipped"
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>

<Story name="Loading renders nothing, dark">
  <NotepadStoryProvider routines="loading">
    <NotepadRowPlayground
      kind="routine"
      id="cstoryroutineshipped"
      actions={NOTE_ACTIONS}
      {onStop}
    />
  </NotepadStoryProvider>
</Story>
