<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, waitFor, within } from "storybook/test";
  import PeoplePlayground from "./PeoplePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/People at scale",
    component: PeoplePlayground,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const rowNames = (canvasElement: HTMLElement) =>
    Array.from(
      canvasElement.querySelectorAll<HTMLElement>("[data-sidebar-activity^='person:'] a p"),
      (row) => row.textContent?.trim() ?? "",
    );

  const openContextMenu = async (row: HTMLElement) => {
    const { left, top, width, height } = row.getBoundingClientRect();

    await fireEvent.contextMenu(row, { clientX: left + width / 2, clientY: top + height / 2 });
  };

  const pinsActiveAndSeeMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getAllByLabelText(m.people_pinned())).toHaveLength(2));

    const names = rowNames(canvasElement);
    const seeMore = canvas.getByRole("link", {
      name: new RegExp(`^${m.sidebar_people_see_more()}`),
    });

    await expect(names.slice(0, 2)).toEqual(["Fabia Becaus", "Austin Powers"]);
    await expect(names).toContain("Ada Okafor");
    await expect(names).not.toContain("Noor Haddad");
    await expect(names).not.toContain("Mira Shah");
    await expect(seeMore.getAttribute("href")).toBe("/people/all");
  };

  const pinnedPersonMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const fabia = await waitFor(() => canvas.getByRole("link", { name: /Fabia Becaus/ }));

    await openContextMenu(fabia);
    await waitFor(() => body.getByRole("menuitem", { name: m.people_actions_unpin() }));

    await expect(
      body.getByRole("menuitem", { name: m.people_actions_move_pin_down() }),
    ).toBeInTheDocument();
    await expect(body.queryByRole("menuitem", { name: m.people_actions_move_pin_up() })).toBeNull();
    await expect(body.queryByRole("menuitem", { name: m.people_actions_pin() })).toBeNull();
  };

  const activePersonMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const ada = await waitFor(() => canvas.getByRole("link", { name: /Ada Okafor/ }));

    await openContextMenu(ada);
    await waitFor(() => body.getByRole("menuitem", { name: m.people_actions_pin() }));

    await expect(body.queryByRole("menuitem", { name: m.people_actions_unpin() })).toBeNull();
    await expect(body.queryByRole("menuitem", { name: m.people_actions_move_pin_up() })).toBeNull();
  };

  const smallTeamShowsEveryone = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(["Ada Okafor", "Austin Powers", "Fabia Becaus"]),
    );
    await expect(
      within(canvasElement).queryByRole("link", { name: new RegExp(m.sidebar_people_see_more()) }),
    ).toBeNull();
  };

  const thinWorkspaceFills = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(rowNames(canvasElement)).toEqual(["Ada Okafor", "Iris Chen", "Omar Diallo"]),
    );
  };

  const hiddenNews = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(rowNames(canvasElement)).toHaveLength(7));
    await expect(canvas.getByText(m.people_sidebar_hidden_activity())).toBeInTheDocument();
  };
</script>

<Story name="Pins, Active and See more" play={pinsActiveAndSeeMore} />
<Story name="Pins, Active and See more, light" args={{ theme: "light" }} />
<Story name="Pins, Active and See more, dark" args={{ theme: "dark" }} />
<Story name="Right-click menu on a pinned person" play={pinnedPersonMenu} />
<Story name="Right-click menu on an active person" play={activePersonMenu} />
<Story name="Busy, with news hidden behind See more" args={{ state: "busy" }} play={hiddenNews} />
<Story
  name="Few DMs, Active fills from teammates"
  args={{ state: "thin" }}
  play={thinWorkspaceFills}
/>
<Story name="Small team, no messages yet" args={{ state: "small" }} play={smallTeamShowsEveryone} />
<Story name="Alone in the workspace, admin" args={{ state: "alone" }} />
<Story name="Alone in the workspace, member" args={{ state: "alone", admin: false }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Load failed" args={{ state: "error" }} />
<Story name="Phone" globals={PHONE} />
<Story name="Phone, small team" args={{ state: "small" }} globals={PHONE} />
