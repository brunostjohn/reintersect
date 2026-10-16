<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import TeamsPlayground from "./TeamsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circles at scale",
    component: TeamsPlayground,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const opacityOf = (element: HTMLElement) => getComputedStyle(element).opacity;

  const pinsAndSeeMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const pins = await waitFor(() => canvas.getAllByLabelText(m.circles_all_pinned()));

    await expect(pins.length).toBeGreaterThan(0);
    await expect(
      canvas.queryByRole("button", { name: m.circles_sidebar_all_circles_options() }),
    ).toBeNull();

    const seeMore = canvas.getByRole("link", {
      name: new RegExp(`^${m.sidebar_circles_see_more()}`),
    });
    const { left, top, width, height } = seeMore.getBoundingClientRect();

    await expect(seeMore.getAttribute("href")).toBe("/circles/all");
    await fireEvent.contextMenu(seeMore, {
      clientX: left + width / 2,
      clientY: top + height / 2,
    });
    await waitFor(() => body.getByRole("menuitem", { name: m.circles_sidebar_hide_active() }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
  };

  const allCirclesFit = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-sidebar-activity^='circle:']")).toHaveLength(3),
    );
    await expect(
      canvas.queryByRole("link", { name: new RegExp(m.sidebar_circles_see_more()) }),
    ).toBeNull();
  };

  const pinnedCircleMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const launch = await waitFor(() => canvas.getByRole("link", { name: /Launch/ }));
    const { left, top, width, height } = launch.getBoundingClientRect();

    await fireEvent.contextMenu(launch, {
      clientX: left + width / 2,
      clientY: top + height / 2,
    });
    await waitFor(() => body.getByRole("menuitem", { name: m.sidebar_favourites_add() }));

    await expect(
      body.getByRole("menuitem", { name: m.circles_actions_unpin() }),
    ).toBeInTheDocument();
    await expect(
      body.getByRole("menuitem", { name: m.circles_actions_move_pin_down() }),
    ).toBeInTheDocument();
    await expect(
      body.getByRole("menuitem", { name: m.circles_actions_add_members() }),
    ).toBeInTheDocument();
    await expect(
      body.getByRole("menuitem", { name: m.circles_actions_circle_settings() }),
    ).toBeInTheDocument();
    await expect(body.queryByRole("menuitem", { name: m.circles_actions_pin() })).toBeNull();
  };

  const activeCircleMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const options = await waitFor(() =>
      canvas.getByRole("button", { name: m.circles_all_row_options({ name: "Research" }) }),
    );

    options.focus();
    await waitFor(() => expect(opacityOf(options)).toBe("1"));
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
</script>

<Story name="Pins, Active and See more with hidden news" play={pinsAndSeeMore} />
<Story name="Right-click menu on a pinned circle" play={pinnedCircleMenu} />
<Story name="Menu on an active circle" play={activeCircleMenu} />
<Story name="A few circles that all fit" args={{ state: "fits" }} play={allCirclesFit} />
<Story name="Active hidden, pins only" args={{ state: "active-hidden" }} />
<Story name="External pins stay out of Circles" args={{ state: "external-pinned" }} />
<Story name="New member, open circles to join" args={{ state: "new-member" }} />
<Story
  name="New member on a phone, open circles to join"
  args={{ state: "new-member" }}
  globals={PHONE}
/>
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Load failed" args={{ state: "error" }} />
<Story name="No circles yet for an admin" args={{ state: "empty" }} />
<Story name="No circles yet for a member" args={{ state: "empty", admin: false }} />
