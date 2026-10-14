<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import PeopleAllPlayground from "./PeopleAllPlayground.svelte";
  import { STORY_CROWD_SIZE } from "./peopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/People/All people",
    component: PeopleAllPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const atUrl = (search: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/people/all${search}`) } },
    },
  });

  const sectionHeadings = (canvasElement: HTMLElement) =>
    Array.from(canvasElement.querySelectorAll("section h2"), (heading) =>
      heading.textContent?.trim(),
    );

  const inboxSections = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(sectionHeadings(canvasElement)).toEqual([
        m.people_all_section_needs_you(),
        m.people_all_section_recent(),
        m.people_all_section_quiet(),
        m.people_all_section_everyone(),
      ]),
    );
    await expect(
      canvas.getByText(m.people_all_reason_waiting_line({ line: "Is the onboarding copy final?" })),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(m.people_all_reason_promise_due({ text: "send the deck" })),
    ).toBeInTheDocument();
    await expect(canvas.getAllByText(m.people_all_never_talked()).length).toBeGreaterThan(0);
  };

  const startSelecting = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const toggle = await waitFor(() => canvas.getByRole("button", { name: m.people_all_select() }));

    await userEvent.click(toggle);

    const [first, second] = await waitFor(() => canvas.getAllByRole("checkbox"));

    if (first) await userEvent.click(first);
    if (second) await userEvent.click(second);

    await expect(canvas.getByRole("toolbar", { name: m.people_all_bulk_label() })).toBeVisible();
  };

  const openBulkMute = async (context: PlayContext) => {
    const canvas = within(context.canvasElement);
    const body = within(context.canvasElement.ownerDocument.body);

    await startSelecting(context);
    await userEvent.click(canvas.getByRole("button", { name: m.people_all_bulk_mute() }));

    return waitFor(() => body.getByRole("textbox", { name: m.notification_mute_input_label() }));
  };

  const bulkMuteChoices = async (context: PlayContext) => {
    const body = within(context.canvasElement.ownerDocument.body);

    await openBulkMute(context);

    await expect(body.getByText(m.notification_mute_one_hour())).toBeInTheDocument();
    await expect(body.getByText(m.notification_mute_one_week())).toBeInTheDocument();
    await expect(body.getByText(m.notification_mute_indefinite())).toBeInTheDocument();
  };

  const bulkMuteWithATypedTime = async (context: PlayContext) => {
    const body = within(context.canvasElement.ownerDocument.body);
    const input = await openBulkMute(context);

    await userEvent.click(input);
    await userEvent.type(input, "tomorrow 9am");

    await waitFor(() => expect(body.getByText(/^Tomorrow, 9:00\sAM$/iu)).toBeInTheDocument());
    await expect(body.getByText(m.notification_mute_one_hour())).toBeInTheDocument();
  };

  const pinnedPersonMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const [options] = await waitFor(() =>
      canvas.getAllByRole("button", {
        name: m.common_a11y_actions_for({ name: "Fabia Becaus" }),
      }),
    );

    if (options) await userEvent.click(options);
    await waitFor(() => body.getByRole("menuitem", { name: m.people_actions_unpin() }));

    await expect(body.queryByRole("menuitem", { name: m.people_actions_move_pin_up() })).toBeNull();
  };

  const mountedRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-person-row]").length;

  const crowdMountsAWindow = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(mountedRows(canvasElement)).toBeGreaterThan(0));
    await expect(mountedRows(canvasElement)).toBeLessThan(STORY_CROWD_SIZE / 2);
  };

  const everyoneRow = (canvasElement: HTMLElement, personId: string) =>
    canvasElement.querySelector(`[data-person-row="everyone:${personId}"]`);

  const crowdPagesToZ = async ({ canvasElement }: PlayContext) => {
    const scroller = canvasElement.querySelector("main");

    await waitFor(() => expect(everyoneRow(canvasElement, "member-ada")).not.toBeNull());
    await expect(everyoneRow(canvasElement, "member-theo")).toBeNull();
    await waitFor(
      () => {
        scroller?.scrollTo({ top: scroller.scrollHeight });
        expect(everyoneRow(canvasElement, "member-theo")).not.toBeNull();
      },
      { timeout: 15_000, interval: 250 },
    );
    await expect(mountedRows(canvasElement)).toBeLessThan(STORY_CROWD_SIZE / 2);
  };

  const everyoneFailed = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => canvas.getByText(m.people_all_load_failed()));
    await expect(
      canvas.getByRole("button", { name: m.common_actions_try_again() }),
    ).toBeInTheDocument();
  };

  const rightClickPerson = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-person-row] a");

      if (found === null) throw new Error("no person row yet");
      return found;
    });

    await userEvent.pointer({ keys: "[MouseRight]", target: row });
    await waitFor(() => body.getByRole("menuitem", { name: m.common_actions_copy_link() }));
  };
</script>

<Story name="Needs you, Recent, Quiet and Everyone" play={inboxSections} />
<Story
  name="500 people"
  exportName="FiveHundredPeople"
  args={{ state: "crowd" }}
  play={crowdMountsAWindow}
/>
<Story
  name="500 people, paging Everyone A to Z"
  exportName="FiveHundredPeoplePaging"
  args={{ state: "crowd" }}
  play={crowdPagesToZ}
/>
<Story
  name="500 people, Quiet shown"
  exportName="FiveHundredPeopleQuietShown"
  args={{ state: "crowd", quietOpen: true }}
/>
<Story
  name="500 people, phone"
  exportName="FiveHundredPeoplePhone"
  args={{ state: "crowd" }}
  globals={PHONE}
/>
<Story name="Right-click a person" play={rightClickPerson} />
<Story name="Populated, light" args={{ theme: "light" }} />
<Story name="Populated, dark" args={{ theme: "dark" }} />
<Story name="Quiet people shown" args={{ quietOpen: true }} />
<Story name="Search with no results" parameters={atUrl("?q=astronaut")} />
<Story name="Search by title" parameters={atUrl("?q=design")} />
<Story name="Selecting people for bulk actions" play={startSelecting} />
<Story name="Bulk mute durations" play={bulkMuteChoices} />
<Story name="Bulk mute with a typed time" play={bulkMuteWithATypedTime} />
<Story name="Row menu on a pinned person" play={pinnedPersonMenu} />
<Story name="Small team, no messages yet" args={{ state: "small" }} />
<Story name="Alone in the workspace, admin" args={{ state: "alone" }} />
<Story name="Alone in the workspace, member" args={{ state: "alone", admin: false }} />
<Story name="Member without Invite" args={{ admin: false }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Load failed" args={{ state: "error" }} />
<Story name="Everyone loading" args={{ state: "everyoneLoading" }} />
<Story name="Everyone failed to load" args={{ state: "everyoneError" }} play={everyoneFailed} />
<Story name="Phone" globals={PHONE} />
<Story name="Phone, selecting" globals={PHONE} play={startSelecting} />
<Story name="Phone, bulk mute with a typed time" globals={PHONE} play={bulkMuteWithATypedTime} />
