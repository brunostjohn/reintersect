<script module lang="ts">
  import type { StoryListView, StoryPageRow } from "@reintersect/zero";
  import type { StoryChipView, StoryRowFacesView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import StoriesPlayground from "$lib/components/stories/StoriesPlayground.svelte";
  import {
    FUNDRAISING_STORY,
    LONG_TITLE_STORY,
    MIXED_WAITING_STORY,
    MOBILE_STORY,
    ONBOARDING_STORY,
    PARTNER_STORY,
    POPULATED_STORIES,
    PRICING_STORY,
    PROBABLE_PARTNER_STORY,
    RETENTION_STORY,
    storyChip,
    storyFaces,
    UNTITLED_STORY,
    VENDOR_STORY,
  } from "$lib/components/stories/storiesFixtures";
  import StoriesListMenu from "./StoriesListMenu.svelte";
  import StoryRow from "./StoryRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Row",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  interface RowEntry {
    readonly story: StoryPageRow;
    readonly chip: StoryChipView;
    readonly faces?: StoryRowFacesView;
    readonly unread?: boolean;
  }

  interface RowsOptions {
    readonly entries: ReadonlyArray<RowEntry>;
    readonly filter?: StoryListView;
    readonly narrow?: boolean;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const ondismiss = fn();

  const onrestore = fn();

  const onretry = fn();

  const NARROW_ROWS = [
    { story: MOBILE_STORY, chip: storyChip(MOBILE_STORY, "Grace") },
    { story: ONBOARDING_STORY, chip: storyChip(ONBOARDING_STORY) },
    { story: LONG_TITLE_STORY, chip: storyChip(LONG_TITLE_STORY) },
    { story: FUNDRAISING_STORY, chip: storyChip(FUNDRAISING_STORY, "Kai") },
  ];

  const chipReads =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      const chip = await within(canvasElement).findByText(label, {
        selector: "[data-story-phase-label]",
      });

      await expect(chip).toBeVisible();
    };

  const marksTheLead =
    (probable: boolean) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(canvasElement.querySelector("[data-story-phase-external]")).not.toBeNull();
      await expect(canvasElement.querySelector("[data-story-phase-probable]") !== null).toBe(
        probable,
      );
    };

  const UNREAD_ROWS = [
    { story: MOBILE_STORY, chip: storyChip(MOBILE_STORY, "Grace"), unread: true },
    { story: ONBOARDING_STORY, chip: storyChip(ONBOARDING_STORY) },
    { story: LONG_TITLE_STORY, chip: storyChip(LONG_TITLE_STORY), unread: true },
    { story: UNTITLED_STORY, chip: storyChip(UNTITLED_STORY), unread: true },
  ];

  const marksUnreadRows = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelectorAll("[data-story-unread]")).toHaveLength(3);
    await expect(
      await within(canvasElement).findAllByRole("link", {
        name: new RegExp(`^${m.stories_row_unread()}`),
      }),
    ).toHaveLength(3);
  };

  const opensTheMenu = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.stories_row_actions() }),
    );

    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.stories_row_dismiss(),
      }),
    ).toBeVisible();
  };
</script>

{#snippet rows({ entries, filter = "live", narrow = false }: RowsOptions)}
  <StoriesListMenu {filter} {ondismiss} {onrestore} {onretry}>
    {#snippet children(menuProps)}
      <div {...menuProps} class={narrow ? "p-4" : "p-8"}>
        {#each entries as { story, chip, faces, unread }, index (story.id)}
          <StoryRow
            {story}
            {chip}
            faces={faces ?? storyFaces(story)}
            previous={index === 0 ? undefined : entries[index - 1]?.story}
            {unread}
            {onretry}
            {ondismiss}
          />
        {/each}
      </div>
    {/snippet}
  </StoriesListMenu>
{/snippet}

<Story name="Machine title">
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: PRICING_STORY, chip: storyChip(PRICING_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story name="Person title">
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: RETENTION_STORY, chip: storyChip(RETENTION_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story name="Waiting on someone" play={chipReads("Waiting on Grace")}>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: MOBILE_STORY, chip: storyChip(MOBILE_STORY, "Grace") }] })}
  </StoriesPlayground>
</Story>

<Story name="Waiting, person not readable" play={chipReads("Waiting")}>
  <StoriesPlayground rows={POPULATED_STORIES} people="error" width="56rem">
    {@render rows({ entries: [{ story: MOBILE_STORY, chip: storyChip(MOBILE_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story name="Waiting on you" play={chipReads(m.circle_chat_status_waiting_on_you())}>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: ONBOARDING_STORY, chip: storyChip(ONBOARDING_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story name="Waiting on an outside party" play={chipReads("Waiting on the auditor")}>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: VENDOR_STORY, chip: storyChip(VENDOR_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story
  name="Waiting on outside people"
  play={async (context) => {
    await chipReads("Waiting on Dana Whitfield and 1 other")(context);
    await marksTheLead(false)(context);
    await expect(
      await within(context.canvasElement).findByRole("img", {
        name: m.stories_row_faces({ count: 3 }),
      }),
    ).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: PARTNER_STORY, chip: storyChip(PARTNER_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story
  name="Probably waiting on an outside person"
  play={async (context) => {
    await chipReads("Waiting on Priya Raman")(context);
    await marksTheLead(true)(context);
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({
      entries: [{ story: PROBABLE_PARTNER_STORY, chip: storyChip(PROBABLE_PARTNER_STORY) }],
    })}
  </StoriesPlayground>
</Story>

<Story
  name="Waiting on members and outside people"
  play={async (context) => {
    await chipReads("Waiting on Grace and 1 other")(context);
    await expect(context.canvasElement.querySelector("[data-story-phase-external]")).toBeNull();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({
      entries: [{ story: MIXED_WAITING_STORY, chip: storyChip(MIXED_WAITING_STORY, "Grace") }],
    })}
  </StoriesPlayground>
</Story>

<Story
  name="Outside person not readable"
  play={chipReads(m.circle_chat_status_phase({ phase: "waiting" }))}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({
      entries: [
        {
          story: PARTNER_STORY,
          chip: { ...storyChip(PARTNER_STORY), outside: [] },
          faces: storyFaces({ ...PARTNER_STORY, waitingOnPersonIds: [] }),
        },
      ],
    })}
  </StoriesPlayground>
</Story>

<Story
  name="Many faces"
  play={async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("img", {
        name: m.stories_row_faces({ count: 5 }),
      }),
    ).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: FUNDRAISING_STORY, chip: storyChip(FUNDRAISING_STORY, "Kai") }] })}
  </StoriesPlayground>
</Story>

<Story name="Long title">
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: LONG_TITLE_STORY, chip: storyChip(LONG_TITLE_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story
  name="Untitled, no emoji"
  play={async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText(m.stories_untitled())).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: UNTITLED_STORY, chip: storyChip(UNTITLED_STORY) }] })}
  </StoriesPlayground>
</Story>

<Story name="Dismissed row">
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: PRICING_STORY, chip: storyChip(PRICING_STORY) }], filter: "dismissed" })}
  </StoriesPlayground>
</Story>

<Story name="Unread" play={marksUnreadRows}>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: UNREAD_ROWS })}
  </StoriesPlayground>
</Story>

<Story name="Unread, narrow">
  <StoriesPlayground rows={POPULATED_STORIES} width="22rem">
    {@render rows({ entries: UNREAD_ROWS, narrow: true })}
  </StoriesPlayground>
</Story>

<Story name="Row menu" play={opensTheMenu}>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: MOBILE_STORY, chip: storyChip(MOBILE_STORY, "Grace") }] })}
  </StoriesPlayground>
</Story>

<Story name="Narrow">
  <StoriesPlayground rows={POPULATED_STORIES} width="22rem">
    {@render rows({ entries: NARROW_ROWS, narrow: true })}
  </StoriesPlayground>
</Story>

<Story name="Light" parameters={LIGHT}>
  <StoriesPlayground rows={POPULATED_STORIES} width="56rem">
    {@render rows({ entries: [{ story: MOBILE_STORY, chip: storyChip(MOBILE_STORY, "Grace") }] })}
  </StoriesPlayground>
</Story>
