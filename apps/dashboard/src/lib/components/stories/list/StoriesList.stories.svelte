<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import StoriesPlayground from "$lib/components/stories/StoriesPlayground.svelte";
  import {
    FIVE_HUNDRED_STORIES,
    MANY_STORIES,
    OUTSIDE_STORIES,
    POPULATED_STORIES,
  } from "$lib/components/stories/storiesFixtures";
  import StoriesList from "./StoriesList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/List",
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };

  const onretry = fn();

  const onclearsearch = fn();

  const FAST_SCROLL_STEPS = 30;

  const MOUNTED_ROWS_CEILING = 150;

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const chipLabelOf = (canvasElement: HTMLElement, storyId: string) =>
    canvasElement.querySelector(`[data-story-row="${storyId}"] [data-story-phase-label]`)
      ?.textContent;

  const WITH_OUTSIDE_PEOPLE = [...OUTSIDE_STORIES, ...POPULATED_STORIES];

  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const mountedRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-row]").length;

  const scrollsFast = async ({ canvasElement }: PlayContext) => {
    await within(canvasElement).findByText("Workstream 1");

    const scroller = canvasElement.querySelector<HTMLElement>("main");

    if (scroller === null) throw new Error("Missing the list scroller");

    for (const step of Array.makeBy(FAST_SCROLL_STEPS, (index) => index + 1)) {
      scroller.scrollTop = step * scroller.clientHeight * 2;
      await nextFrame();
      await expect(mountedRows(canvasElement)).toBeLessThan(MOUNTED_ROWS_CEILING);
    }

    await waitFor(
      () => {
        scroller.scrollTop = scroller.scrollHeight;

        expect(canvasElement.querySelector('[data-story-row="story-many-499"]')).not.toBeNull();
      },
      { timeout: 20_000 },
    );
    await expect(mountedRows(canvasElement)).toBeLessThan(MOUNTED_ROWS_CEILING);
  };

  const opensTheMenuBeforeTheRowUpgrades = async ({ canvasElement }: PlayContext) => {
    const button = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        '[data-story-row-body="story-mobile"] [data-story-row-menu]',
      );

      if (found === null) throw new Error("Missing the row menu button");

      return found;
    });

    await userEvent.click(button);

    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.stories_row_dismiss(),
      }),
    ).toBeVisible();
  };
</script>

<Story
  name="Waiting row held until the person loads"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByText("Mobile app")).toBeNull();
    await expect(canvas.queryByText("Pricing v2")).toBeNull();

    await canvas.findByText("Mobile app", {}, { timeout: 4000 });

    await expect(chipLabelOf(canvasElement, "story-mobile")).toBe("Waiting on Grace");
    await expect(canvas.getByText("Pricing v2")).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} people="delayed" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Outside people held until they load"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByText("Acme renewal")).toBeNull();

    await canvas.findByText("Acme renewal", {}, { timeout: 4000 });

    await expect(chipLabelOf(canvasElement, "story-partner")).toBe(
      "Waiting on Dana Whitfield and 1 other",
    );
    await expect(chipLabelOf(canvasElement, "story-redlines")).toBe("Waiting on Priya Raman");
    await expect(chipLabelOf(canvasElement, "story-launch-partners")).toBe(
      "Waiting on Grace and 1 other",
    );
  }}
>
  <StoriesPlayground rows={WITH_OUTSIDE_PEOPLE} people="delayed" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Outside people read fails"
  play={async ({ canvasElement }) => {
    await within(canvasElement).findByText("Acme renewal");

    await waitFor(() => expect(chipLabelOf(canvasElement, "story-partner")).toBe("Waiting"));
  }}
>
  <StoriesPlayground rows={WITH_OUTSIDE_PEOPLE} people="error" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Person read fails"
  play={async ({ canvasElement }) => {
    await within(canvasElement).findByText("Mobile app");

    await waitFor(() => expect(chipLabelOf(canvasElement, "story-mobile")).toBe("Waiting"));
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} people="error" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Person not found"
  play={async ({ canvasElement }) => {
    await within(canvasElement).findByText("Mobile app");

    await waitFor(() => expect(chipLabelOf(canvasElement, "story-mobile")).toBe("Waiting"));
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} people="missing" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Group labels at phase changes"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Mobile app")).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-story-group]").length).toBeGreaterThan(2);
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story name="Light" parameters={LIGHT}>
  <StoriesPlayground rows={POPULATED_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Long list, 200"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByText("Workstream 1");

    const rendered = canvasElement.querySelectorAll("[data-story-row]").length;

    await expect(rendered).toBeGreaterThan(0);
    await expect(rendered).toBeLessThan(200);
  }}
>
  <StoriesPlayground rows={MANY_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story name="500 rows, scrolled fast" exportName="FiveHundredScrolledFast" play={scrollsFast}>
  <StoriesPlayground rows={FIVE_HUNDRED_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story name="Row menu on first paint" play={opensTheMenuBeforeTheRowUpgrades}>
  <StoriesPlayground rows={POPULATED_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story name="Dismissed">
  <StoriesPlayground rows={POPULATED_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList
        filter="dismissed"
        q={undefined}
        query=""
        retryEpoch={0}
        {onretry}
        {onclearsearch}
      />
    </div>
  </StoriesPlayground>
</Story>

<Story name="Loading">
  <StoriesPlayground rows="loading" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Error"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: m.common_actions_try_again() }),
    ).toBeVisible();
  }}
>
  <StoriesPlayground rows="error" width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Empty"
  play={async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.stories_empty_title())).toBeVisible();
  }}
>
  <StoriesPlayground rows={[]} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story
  name="Search with no results"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: m.common_actions_clear_search() }),
    ).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q="zebra" query="zebra" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>
