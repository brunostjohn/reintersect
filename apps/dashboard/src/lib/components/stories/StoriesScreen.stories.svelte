<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoriesPlayground from "./StoriesPlayground.svelte";
  import StoriesScreen from "./StoriesScreen.svelte";
  import { POPULATED_STORIES, PRICING_STORY, STORY_BRIEF_SENTENCES } from "./storiesFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Screen",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const atUrl = (search: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/stories${search}`) } },
    },
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const LIGHT = { darkMode: { current: "light" } };

  const showsOnlyDoing = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Pricing v2")).toBeVisible();
    await expect(canvas.queryByText("Mobile app")).toBeNull();
    await expect(
      canvas.getByRole("button", {
        name: m.stories_phase_filter_trigger({
          status: m.circle_chat_status_phase({ phase: "doing" }),
        }),
      }),
    ).toBeVisible();
  };

  const showsBriefAndRows = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("region", { name: m.stories_brief_label() }),
    ).toBeVisible();
    await expect(await canvas.findByText("Pricing v2")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: m.stories_row_actions() })[0]).toBeVisible();
  };
</script>

<Story name="Populated" parameters={atUrl("?view=list")} play={showsBriefAndRows}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="Light" parameters={{ ...atUrl("?view=list"), ...LIGHT }} play={showsBriefAndRows}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="Phone" parameters={atUrl("?view=list")} globals={PHONE}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Timeline"
  parameters={atUrl("?view=timeline")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvasElement.querySelector("[data-stories-timeline]")).not.toBeNull(),
    );
    await expect(await canvas.findByText("Pricing v2")).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.stories_timeline_today() })).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="Timeline light" parameters={{ ...atUrl("?view=timeline"), ...LIGHT }}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="Timeline loading" parameters={atUrl("?view=timeline")}>
  <StoriesPlayground rows="loading" brief="loading">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Timeline empty"
  parameters={atUrl("?view=timeline")}
  play={async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.stories_empty_title())).toBeVisible();
  }}
>
  <StoriesPlayground rows={[]} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="No brief yet" parameters={atUrl("?view=list")}>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="Loading" parameters={atUrl("?view=list")}>
  <StoriesPlayground rows="loading" brief="loading">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Error"
  parameters={atUrl("?view=list")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.stories_load_failed())).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.common_actions_try_again() })).toBeVisible();
  }}
>
  <StoriesPlayground rows="error" brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Empty"
  parameters={atUrl("?view=list")}
  play={async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.stories_empty_title())).toBeVisible();
  }}
>
  <StoriesPlayground rows={[]} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Dismissed"
  parameters={atUrl("?view=list&filter=dismissed")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await expect(await canvas.findByText("Team lunch spots")).toBeVisible();

    const [actions] = canvas.getAllByRole("button", { name: m.stories_row_actions() });

    if (actions === undefined) return;

    await waitFor(() => expect(actions).toBeEnabled());
    await userEvent.click(actions);
    await waitFor(() =>
      expect(body.getByRole("menuitem", { name: m.stories_row_restore() })).toBeVisible(),
    );
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Search with no results"
  parameters={atUrl("?view=list&q=zebra")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByText(m.stories_no_results({ query: "zebra" })),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: m.common_actions_clear_search() }),
    ).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story name="Filtered by status" parameters={atUrl("?view=list&phase=doing")} play={showsOnlyDoing}>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Filtered by status light"
  parameters={{ ...atUrl("?view=list&phase=doing"), ...LIGHT }}
  play={showsOnlyDoing}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Timeline filtered by status"
  parameters={atUrl("?view=timeline&phase=waiting")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Mobile app")).toBeVisible();
    await expect(canvas.queryByText("Pricing v2")).toBeNull();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Status menu"
  parameters={atUrl("?view=list")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await canvas.findByRole("button", {
        name: m.stories_phase_filter_trigger({ status: m.stories_phase_filter_any() }),
      }),
    );
    await waitFor(() =>
      expect(body.getByRole("menuitemradio", { name: m.stories_phase_filter_any() })).toBeVisible(),
    );
    await expect(
      body.getByRole("menuitemradio", { name: m.circle_chat_status_phase({ phase: "quiet" }) }),
    ).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="No stories with this status"
  parameters={atUrl("?view=list&phase=quiet")}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.stories_phase_empty_title())).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.stories_phase_clear() })).toBeVisible();
  }}
>
  <StoriesPlayground rows={[PRICING_STORY]} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>

<Story
  name="Phone filtered by status"
  parameters={atUrl("?view=list&phase=waiting")}
  globals={PHONE}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesScreen />
  </StoriesPlayground>
</Story>
