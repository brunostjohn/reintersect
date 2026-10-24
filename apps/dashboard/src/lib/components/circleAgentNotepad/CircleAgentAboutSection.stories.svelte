<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import NotepadStoryPlayground from "./NotepadStoryPlayground.svelte";
  import NotepadStoryProvider from "./NotepadStoryProvider.svelte";
  import {
    STORY_NOTEPAD_CIRCLES,
    storyCircleRoutines,
    storyCircleWatches,
    storyExtraCircleRoutines,
    storyExtraCircleWatches,
  } from "./notepadStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle agent/Routines and watches in About",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const ROUTINES = storyCircleRoutines(STORY_NOTEPAD_CIRCLES.launch);
  const WATCHES = storyCircleWatches(STORY_NOTEPAD_CIRCLES.launch);
  const MANY_ROUTINES = [...ROUTINES, ...storyExtraCircleRoutines(STORY_NOTEPAD_CIRCLES.launch)];
  const MANY_WATCHES = [...WATCHES, ...storyExtraCircleWatches(STORY_NOTEPAD_CIRCLES.launch)];
  const FEW_ROUTINES = ROUTINES.slice(0, 2);
  const FEW_WATCHES = WATCHES.slice(0, 1);

  const section = (canvasElement: HTMLElement) =>
    canvasElement.querySelector('[data-circle-about-section="schedules"]');

  const scheduleRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-notepad-schedule]");

  const rendersNothing = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-notepad-story="about"]')).not.toBeNull(),
    );
    await expect(section(canvasElement)).toBeNull();
    await expect(within(canvasElement).queryByRole("alert")).toBeNull();
  };

  const showsAFew = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(scheduleRows(canvasElement)).toHaveLength(3));
    await expect(
      within(canvasElement).getByRole("heading", {
        name: m.circle_agent_notepad_schedules_title(),
      }),
    ).toBeVisible();
    await expect(canvasElement.querySelector("[data-circle-about-all-schedules]")).toBeNull();
  };

  const capsAtFive = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(scheduleRows(canvasElement)).toHaveLength(5));
    await expect(
      canvasElement.querySelectorAll('[data-notepad-schedule-kind="watch"]'),
    ).toHaveLength(0);
    await expect(section(canvasElement)?.querySelector("h3 + span")).toHaveTextContent("8");

    const seeAll = canvas.getByRole("button", { name: m.circle_agent_notepad_see_all() });

    await expect(seeAll).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(seeAll);
    await waitFor(() => expect(scheduleRows(canvasElement)).toHaveLength(8));
    await expect(
      canvasElement.querySelectorAll('[data-notepad-schedule-kind="watch"]'),
    ).toHaveLength(3);

    const showFewer = canvas.getByRole("button", { name: m.common_actions_show_fewer() });

    await expect(showFewer).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(showFewer);
    await waitFor(() => expect(scheduleRows(canvasElement)).toHaveLength(5));
  };

  const hidesStop = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(scheduleRows(canvasElement)).toHaveLength(3));
    await expect(
      canvas.queryByRole("button", { name: m.circle_agent_notepad_stop_routine() }),
    ).toBeNull();
    await expect(
      canvas.queryByRole("button", { name: m.circle_agent_notepad_stop_watch() }),
    ).toBeNull();
  };

  const showsLoadFailure = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await canvas.findByText(m.circle_agent_notepad_schedules_load_failed());
    await expect(scheduleRows(canvasElement)).toHaveLength(0);
  };

  const stopsRoutine = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const stop = await canvas.findAllByRole("button", {
      name: m.circle_agent_notepad_stop_routine(),
    });

    await userEvent.click(stop[0]);
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('[data-notepad-schedule-kind="routine"]')).toHaveLength(
        1,
      ),
    );
  };
</script>

<Story name="None, renders nothing, dark" play={rendersNothing}>
  <NotepadStoryProvider><NotepadStoryPlayground view="about" /></NotepadStoryProvider>
</Story>

<Story name="Three, dark" play={showsAFew}>
  <NotepadStoryProvider routines={FEW_ROUTINES} watches={FEW_WATCHES}>
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Three, light" play={showsAFew}>
  <NotepadStoryProvider theme="light" routines={FEW_ROUTINES} watches={FEW_WATCHES}>
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Eight, capped at five with See all, dark" play={capsAtFive}>
  <NotepadStoryProvider routines={MANY_ROUTINES} watches={MANY_WATCHES}>
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Eight, capped at five with See all, light" play={capsAtFive}>
  <NotepadStoryProvider theme="light" routines={MANY_ROUTINES} watches={MANY_WATCHES}>
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Non-manager can't stop, dark" play={hidesStop}>
  <NotepadStoryProvider
    routines={FEW_ROUTINES}
    watches={FEW_WATCHES}
    workspaceRole="member"
    circleRole="member"
    joined={false}
  >
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Loading, renders nothing, dark" play={rendersNothing}>
  <NotepadStoryProvider routines="loading" watches="loading">
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Error, dark" play={showsLoadFailure}>
  <NotepadStoryProvider routines="error" watches="error">
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>

<Story name="Stops a routine, dark" play={stopsRoutine}>
  <NotepadStoryProvider routines={FEW_ROUTINES} watches={FEW_WATCHES}>
    <NotepadStoryPlayground view="about" />
  </NotepadStoryProvider>
</Story>
