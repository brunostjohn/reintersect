<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import CirclesAllPlayground from "./CirclesAllPlayground.svelte";
  import {
    STORY_CROWD_CIRCLE_COUNT,
    STORY_DISCOVER_CROWD_COUNT,
    STORY_DISCOVER_CROWD_LAST_ID,
  } from "./circlesStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/All circles",
    component: CirclesAllPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const atUrl = (search: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/circles/all${search}`) } },
    },
  });

  const startSelecting = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const toggle = await waitFor(() =>
      canvas.getByRole("button", { name: m.circles_all_select() }),
    );

    await userEvent.click(toggle);

    const [first, second] = await waitFor(() => canvas.getAllByRole("checkbox"));

    if (first) await userEvent.click(first);
    if (second) await userEvent.click(second);
  };

  const bulkMuteWithATypedTime = async (context: PlayContext) => {
    const canvas = within(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);

    await startSelecting(context);
    await userEvent.click(canvas.getByRole("button", { name: m.circles_all_bulk_mute() }));

    const input = await waitFor(() =>
      body.getByRole("textbox", { name: m.notification_mute_input_label() }),
    );

    await userEvent.click(input);
    await userEvent.type(input, "tomorrow 9am");

    await waitFor(() =>
      expect(body.getByRole("menuitem", { name: /^Tomorrow, 9:00\sAM$/iu })).toBeInTheDocument(),
    );
    await expect(
      body.getByRole("menuitem", { name: m.notification_mute_one_hour() }),
    ).toBeInTheDocument();
  };

  const chooseExternal = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const onGoto = fn();
    const trigger = await waitFor(() =>
      canvas.getByRole("button", {
        name: m.circles_all_filter_trigger({ filter: m.common_labels_all() }),
      }),
    );

    window.addEventListener("storybook:goto", onGoto);
    await userEvent.click(trigger);

    const options = await waitFor(() => body.getAllByRole("menuitemradio"));
    const [all, external] = options;

    await expect(options).toHaveLength(2);
    await expect(all?.textContent).toContain(m.common_labels_all());
    await expect(external?.textContent).toContain(m.connect_sidebar_section_external());
    if (external) await userEvent.click(external);
    await waitFor(() => expect(onGoto).toHaveBeenCalled());
    window.removeEventListener("storybook:goto", onGoto);

    const [event] = onGoto.mock.lastCall ?? [];
    const [url] = event instanceof CustomEvent ? event.detail : [];

    await expect(String(url)).toContain("external=true");
  };

  const unpinnedCircleMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const options = await waitFor(() =>
      canvas.getByRole("button", { name: m.circles_all_row_options({ name: "Research" }) }),
    );

    await userEvent.click(options);
    await waitFor(() => body.getByRole("menuitem", { name: m.sidebar_favourites_add() }));

    await expect(body.getByRole("menuitem", { name: m.circles_actions_pin() })).toBeInTheDocument();
    await expect(
      body.getByRole("menuitem", { name: m.circles_actions_add_members() }),
    ).toBeInTheDocument();
    await expect(
      body.getByRole("menuitem", { name: m.circles_actions_circle_settings() }),
    ).toBeInTheDocument();
    await expect(body.queryByRole("menuitem", { name: m.circles_actions_unpin() })).toBeNull();
  };

  const mountedRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-circle-row]").length;

  const crowdMountsAWindow = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(mountedRows(canvasElement)).toBeGreaterThan(0));
    await expect(mountedRows(canvasElement)).toBeLessThan(STORY_CROWD_CIRCLE_COUNT / 2);
  };

  const discoverPagesToTheEnd = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const scroller = canvasElement.querySelector("main");
    const showMore = await waitFor(() =>
      canvas.getByRole("button", { name: m.circles_all_show_more() }),
    );

    await userEvent.click(showMore);
    await waitFor(() => expect(mountedRows(canvasElement)).toBeGreaterThan(0));
    await expect(mountedRows(canvasElement)).toBeLessThan(STORY_DISCOVER_CROWD_COUNT / 2);
    await waitFor(
      () => {
        scroller?.scrollTo({ top: scroller.scrollHeight });
        expect(
          canvasElement.querySelector(`[data-circle-row="${STORY_DISCOVER_CROWD_LAST_ID}"]`),
        ).not.toBeNull();
      },
      { timeout: 10_000 },
    );
    await expect(mountedRows(canvasElement)).toBeLessThan(STORY_DISCOVER_CROWD_COUNT / 2);
  };

  const leaveFromRowMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const options = await waitFor(() =>
      canvas.getByRole("button", { name: m.circles_all_row_options({ name: "Research" }) }),
    );

    await userEvent.click(options);
    await userEvent.click(
      await waitFor(() => body.getByRole("menuitem", { name: m.circles_actions_leave_circle() })),
    );
    await waitFor(() =>
      expect(
        body.getByRole("dialog", { name: m.circles_all_leave_title({ count: 1 }) }),
      ).toBeVisible(),
    );
  };

  const rightClickCircle = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>('[data-circle-row="team-research"] a');

      if (found === null) throw new Error("no Research row yet");
      return found;
    });

    await userEvent.pointer({ keys: "[MouseRight]", target: row });
    await waitFor(() => body.getByRole("menuitem", { name: m.circles_actions_pin() }));
  };
</script>

<Story name="Needs you, Active, Quiet, External and Discover" />
<Story name="Quiet circles shown" args={{ state: "quiet-open" }} />
<Story
  name="300 circles"
  exportName="ThreeHundredCircles"
  args={{ crowd: true }}
  play={crowdMountsAWindow}
/>
<Story
  name="300 circles, Quiet shown"
  exportName="ThreeHundredCirclesQuietShown"
  args={{ crowd: true, state: "quiet-open" }}
/>
<Story
  name="300 circles, phone"
  exportName="ThreeHundredCirclesPhone"
  args={{ crowd: true }}
  globals={PHONE}
/>
<Story
  name="400 circles to discover"
  exportName="FourHundredToDiscover"
  args={{ discoverCrowd: true }}
  play={discoverPagesToTheEnd}
/>
<Story
  name="400 circles to discover, phone"
  exportName="FourHundredToDiscoverPhone"
  args={{ discoverCrowd: true }}
  globals={PHONE}
/>
<Story
  name="Searching circles to discover"
  args={{ discoverCrowd: true }}
  parameters={atUrl("?q=design")}
/>
<Story name="Right-click a circle" play={rightClickCircle} />
<Story name="Leaving from the row menu" play={leaveFromRowMenu} />
<Story name="External filter" parameters={atUrl("?external=true")} />
<Story name="Choosing the External filter" play={chooseExternal} />
<Story name="Search with no results" parameters={atUrl("?q=astronomy")} />
<Story name="Selecting circles for bulk actions" play={startSelecting} />
<Story name="Bulk mute with a typed time" play={bulkMuteWithATypedTime} />
<Story name="Row menu on an unpinned circle" play={unpinnedCircleMenu} />
<Story name="Member without Create" args={{ admin: false }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Load failed" args={{ state: "error" }} />
<Story name="Discover load failed" args={{ state: "discover-error" }} />
<Story name="No circles yet" args={{ state: "empty" }} />
<Story name="Phone" globals={PHONE} />
<Story name="Phone, selecting" globals={PHONE} play={startSelecting} />
