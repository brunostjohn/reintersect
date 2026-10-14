<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import SidebarSeeMoreRowPlayground from "./SidebarSeeMoreRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/See more row",
    component: SidebarSeeMoreRowPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const seeMoreLinks = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const links = within(canvasElement).getAllByRole("link", {
        name: new RegExp(`^${m.sidebar_circles_see_more()}`),
      });

      if (links.length !== 2) throw new Error("Expected a See more row in both sections");

      return links;
    });

  const sameRowOnBothSections = async ({ canvasElement }: PlayContext) => {
    const [circles, agents] = await seeMoreLinks(canvasElement);

    await expect(circles?.getAttribute("href")).toBe("/circles/all");
    await expect(agents?.getAttribute("href")).toBe("/agents/all");
    await expect(circles?.className).toBe(agents?.className);
    await expect(circles?.querySelector("svg")).not.toBeNull();
    await expect(
      within(canvasElement).queryByRole("button", {
        name: m.circles_sidebar_all_circles_options(),
      }),
    ).toBeNull();
  };

  const rightClickOpensCircleOptions = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const [circles] = await seeMoreLinks(canvasElement);

    if (!circles) throw new Error("Expected the circles See more row");

    const { left, top, width, height } = circles.getBoundingClientRect();

    await fireEvent.contextMenu(circles, {
      clientX: left + width / 2,
      clientY: top + height / 2,
    });
    await waitFor(() => body.getByRole("menuitem", { name: m.circles_sidebar_hide_active() }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
  };
</script>

<Story name="Light" args={{ theme: "light" }} play={sameRowOnBothSections} />
<Story name="Dark" args={{ theme: "dark" }} play={sameRowOnBothSections} />
<Story name="Phone, light" args={{ theme: "light" }} globals={PHONE} />
<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />
<Story name="Active on all circles, light" args={{ theme: "light", active: "circles" }} />
<Story name="Active on all chats, dark" args={{ theme: "dark", active: "agents" }} />
<Story name="No hidden news, light" args={{ theme: "light", news: false }} />
<Story
  name="Right-click opens circle options, light"
  args={{ theme: "light" }}
  play={rightClickOpensCircleOptions}
/>
