<script module lang="ts">
  import type { StoryPresenceEntry } from "$lib/components/stories/presence/storyPresence";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import { STORY_NOW } from "$lib/components/stories/storiesFixtures";
  import StoryHeaderActions from "./StoryHeaderActions.svelte";
  import StoryScreenPlayground from "./StoryScreenPlayground.svelte";
  import {
    SCREEN_PRESENCE_AGENT_WRITING,
    SCREEN_PRESENCE_CROWD,
    SCREEN_PRESENCE_PEOPLE,
    SCREEN_STORY_ID,
  } from "./storyScreenFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story header actions",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const WIDE = "60rem";

  const NARROW = "22rem";

  const onmerge = fn();

  const onshare = fn();

  const showsActions = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.common_actions_share())).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.stories_row_actions() })).toBeVisible();
  };

  const opensOneMenu = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.stories_row_actions() }),
    );
    await expect(
      await within(document.body).findByRole("menuitem", { name: m.common_actions_copy_link() }),
    ).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-story-menu]")).toHaveLength(1);
  };

  const sharesFromThePill = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const pill = await canvas.findByRole("button", { name: m.stories_page_share_label() });

    await expect(pill).toBeVisible();
    await userEvent.click(pill);
    await expect(onshare).toHaveBeenLastCalledWith("story_header");
  };

  const sharesFromTheMenu = async ({ canvasElement }: PlayContext) => {
    const body = within(document.body);

    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.stories_row_actions() }),
    );
    await userEvent.click(await body.findByRole("menuitem", { name: m.public_links_menu_share() }));
    await expect(onshare).toHaveBeenLastCalledWith("story_menu");
  };

  const collapsesIntoTheMenu = async (context: PlayContext) => {
    await expect(
      within(context.canvasElement).queryByRole("button", { name: m.stories_page_share_label() }),
    ).toBeNull();
    await sharesFromTheMenu(context);
  };

  const opensSetStatus = async ({ canvasElement }: PlayContext) => {
    const body = within(document.body);

    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: m.stories_row_actions() }),
    );
    await userEvent.click(
      await body.findByRole("menuitem", { name: m.circle_chat_machine_set_status() }),
    );
    await expect(
      await body.findByRole("menuitemradio", {
        name: m.circle_chat_status_phase({ phase: "doing" }),
      }),
    ).toBeVisible();
  };

  const setsStatusByKeyboard = async ({ canvasElement }: PlayContext) => {
    const body = within(document.body);
    const trigger = await within(canvasElement).findByRole("button", {
      name: m.stories_row_actions(),
    });

    trigger.focus();
    await userEvent.keyboard("{Enter}");

    const setStatus = await body.findByRole("menuitem", {
      name: m.circle_chat_machine_set_status(),
    });

    setStatus.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(
      await body.findByRole("menuitemradio", {
        name: m.circle_chat_status_phase({ phase: "waiting" }),
      }),
    ).toBeVisible();
  };

  const hidesSharing = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(document.body);

    await expect(canvas.queryByRole("button", { name: m.stories_page_share_label() })).toBeNull();
    await userEvent.click(await canvas.findByRole("button", { name: m.stories_row_actions() }));
    await expect(
      await body.findByRole("menuitem", { name: m.common_actions_copy_link() }),
    ).toBeVisible();
    await expect(body.queryByRole("menuitem", { name: m.public_links_menu_share() })).toBeNull();
  };
</script>

{#snippet actions(
  width: string,
  presence: ReadonlyArray<StoryPresenceEntry>,
  cooling = false,
  shareable = true,
  known = true,
)}
  <StoryScreenPlayground>
    <div class="p-8">
      <div class="@container/story-page" style:width={width}>
        <div class="flex justify-end">
          <StoryHeaderActions
            storyId={SCREEN_STORY_ID}
            phase="waiting"
            updateRequestedAt={cooling ? STORY_NOW : null}
            {presence}
            {onmerge}
            share={{ known, shareable, open: onshare }}
          />
        </div>
      </div>
    </div>
  </StoryScreenPlayground>
{/snippet}

<Story asChild name="Wide" play={showsActions}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Narrow" play={collapsesIntoTheMenu}>
  {@render actions(NARROW, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="One menu when open" play={opensOneMenu}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Nobody else here"> {@render actions(WIDE, [])} </Story>

<Story asChild name="Crowded"> {@render actions(WIDE, SCREEN_PRESENCE_CROWD)} </Story>

<Story asChild name="Agent writing"> {@render actions(WIDE, SCREEN_PRESENCE_AGENT_WRITING)} </Story>

<Story asChild name="Update requested">
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE, true)}
</Story>

<Story asChild name="Light" parameters={LIGHT} play={showsActions}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Light narrow" parameters={LIGHT} play={collapsesIntoTheMenu}>
  {@render actions(NARROW, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Share pill" play={sharesFromThePill}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Share pill, light" parameters={LIGHT} play={sharesFromThePill}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Share from the menu" play={sharesFromTheMenu}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Not shareable" play={hidesSharing}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE, false, false)}
</Story>

<Story asChild name="Not shareable, light" parameters={LIGHT} play={hidesSharing}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE, false, false)}
</Story>

<Story asChild name="Share gate still loading" play={hidesSharing}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE, false, true, false)}
</Story>

<Story asChild name="Set status from the menu" play={opensSetStatus}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Set status by keyboard" play={setsStatusByKeyboard}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="Set status from the menu, light" parameters={LIGHT} play={opensSetStatus}>
  {@render actions(WIDE, SCREEN_PRESENCE_PEOPLE)}
</Story>
