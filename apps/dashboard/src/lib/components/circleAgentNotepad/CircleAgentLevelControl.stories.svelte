<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import NotepadStoryPlayground from "./NotepadStoryPlayground.svelte";
  import NotepadStoryProvider from "./NotepadStoryProvider.svelte";
  import { STORY_NOTEPAD_CIRCLES } from "./notepadStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle agent/Level control",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PRIVATE_TEAM = { circle: STORY_NOTEPAD_CIRCLES.design, level: null };
  const EXTERNAL_TEAM = { circle: STORY_NOTEPAD_CIRCLES.launch, level: null, external: true };
  const CONNECTED_TEAM = {
    circle: STORY_NOTEPAD_CIRCLES.launch,
    level: "high",
    connected: true,
  } as const;

  const levelOf = (canvasElement: HTMLElement) =>
    canvasElement
      .querySelector("[data-circle-agent-level]")
      ?.getAttribute("data-circle-agent-level");

  const picksHigh = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelOf(canvasElement)).toBe("medium"));
    await userEvent.click(canvas.getByText(m.circle_agent_notepad_level_high()));
    await waitFor(() => expect(levelOf(canvasElement)).toBe("high"));
    await expect(canvas.getByText(m.circle_agent_notepad_level_high_hint())).toBeVisible();
  };

  const staysPutForMembers = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByText(m.circle_agent_notepad_level_admins_only())).toBeVisible(),
    );
    await expect(
      canvas.getByText(m.circle_agent_notepad_level_high()).closest("button"),
    ).toBeDisabled();
    await expect(levelOf(canvasElement)).toBe("medium");
  };

  const locksExternal = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByText(m.circle_agent_notepad_level_external_only())).toBeVisible(),
    );
    await expect(levelOf(canvasElement)).toBe("mentions");
  };

  const linksTo =
    (href: string) =>
    async ({ canvasElement }: PlayContext) => {
      const link = await within(canvasElement).findByRole("link", {
        name: m.circle_agent_notepad_level_add_subscription(),
      });

      await expect(link.getAttribute("href")).toBe(href);
    };

  const showsSaveFailure = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(levelOf(canvasElement)).toBe("medium"));
    await userEvent.click(canvas.getByText(m.circle_agent_notepad_level_low()));
    await within(canvasElement.ownerDocument.body).findByText(
      m.circle_agent_notepad_level_save_failed(),
    );
  };
</script>

<Story name="Admin, public circle, dark" play={picksHigh}>
  <NotepadStoryProvider><NotepadStoryPlayground view="level" /></NotepadStoryProvider>
</Story>

<Story name="Admin, public circle, light">
  <NotepadStoryProvider theme="light"><NotepadStoryPlayground view="level" /></NotepadStoryProvider>
</Story>

<Story name="Private circle starts on Low, dark">
  <NotepadStoryProvider team={PRIVATE_TEAM}>
    <NotepadStoryPlayground view="level" />
  </NotepadStoryProvider>
</Story>

<Story name="Member sees it read only, dark" play={staysPutForMembers}>
  <NotepadStoryProvider circleRole="member">
    <NotepadStoryPlayground view="level" canManage={false} />
  </NotepadStoryProvider>
</Story>

<Story name="External circle stays on Mentions, dark" play={locksExternal}>
  <NotepadStoryProvider team={EXTERNAL_TEAM}>
    <NotepadStoryPlayground view="level" />
  </NotepadStoryProvider>
</Story>

<Story name="Connected circle stays on Mentions, light" play={locksExternal}>
  <NotepadStoryProvider theme="light" team={CONNECTED_TEAM}>
    <NotepadStoryPlayground view="level" />
  </NotepadStoryProvider>
</Story>

<Story name="No workspace subscription, admin, dark" play={linksTo("/settings/workspace/agents")}>
  <NotepadStoryProvider pool="missing">
    <NotepadStoryPlayground view="level" />
  </NotepadStoryProvider>
</Story>

<Story name="No workspace subscription, member, light" play={linksTo("/settings/agents")}>
  <NotepadStoryProvider theme="light" pool="missing" workspaceRole="member">
    <NotepadStoryPlayground view="level" />
  </NotepadStoryProvider>
</Story>

<Story name="Loading renders nothing, dark">
  <NotepadStoryProvider pool="loading"
    ><NotepadStoryPlayground view="level" /></NotepadStoryProvider
  >
</Story>

<Story name="Saving fails, dark" play={showsSaveFailure}>
  <NotepadStoryProvider failMutations>
    <NotepadStoryPlayground view="level" />
  </NotepadStoryProvider>
</Story>
