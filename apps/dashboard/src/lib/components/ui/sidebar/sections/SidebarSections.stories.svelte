<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import SidebarSectionsPlayground from "./SidebarSectionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Sections",
    component: SidebarSectionsPlayground,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const PAUSED = {
    key: "people",
    order: ["favourites", "people", "circles", "external", "agents"],
  } as const;

  const LONG_PRESS_MS = 800;

  const sectionOrder = (root: ParentNode) =>
    Array.from(
      root.querySelectorAll<HTMLElement>("[data-sidebar-section]"),
      (section) => section.dataset.sidebarSection,
    );

  const header = (root: ParentNode, key: string) => {
    const found = root.querySelector<HTMLElement>(
      `[data-sidebar-section="${key}"] [data-sidebar-section-header]`,
    );

    if (found === null) throw new Error(`No header for ${key}`);

    return found;
  };
</script>

<Story name="Drag a header, sections fold" args={{ story: "drag", theme: "dark" }} />
<Story name="Drag a header, sections fold, light" args={{ story: "drag-light", theme: "light" }} />
<Story
  name="Mid-drag, slot open above Circles"
  args={{ story: "paused", theme: "dark", preview: PAUSED }}
  play={async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("[data-sidebar-section-slot]")).not.toBeNull());
    await expect(sectionOrder(canvasElement)).toEqual(PAUSED.order);
  }}
/>
<Story
  name="Mid-drag, slot open above Circles, light"
  args={{ story: "paused-light", theme: "light", preview: PAUSED }}
/>
<Story
  name="Alternative: sections keep their contents"
  args={{ story: "keep", theme: "dark", fold: false }}
/>
<Story
  name="Alternative mid-drag, full-height slot"
  args={{ story: "keep-paused", theme: "dark", fold: false, preview: PAUSED }}
/>
<Story
  name="Alternative mid-drag, full-height slot, light"
  args={{ story: "keep-paused-light", theme: "light", fold: false, preview: PAUSED }}
/>
<Story
  name="Reorder with Alt and the arrow keys"
  args={{ story: "keyboard", theme: "dark" }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const people = canvas.getByRole("button", { name: "People" });

    people.focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{ArrowUp}{/Alt}");
    await waitFor(() =>
      expect(sectionOrder(canvasElement)).toEqual([
        "favourites",
        "circles",
        "people",
        "external",
        "agents",
      ]),
    );
    await expect(people).toHaveFocus();
    await expect(canvas.getByRole("status")).toHaveTextContent("Moved People to position 3 of 5");
  }}
/>
<Story
  name="Move down from the right-click menu"
  args={{ story: "menu", theme: "dark" }}
  play={async ({ canvasElement }) => {
    const circles = header(canvasElement, "circles");
    const { left, top } = circles.getBoundingClientRect();

    await fireEvent.contextMenu(circles, { clientX: left + 24, clientY: top + 12 });
    await userEvent.click(await within(document.body).findByRole("menuitem", { name: "Move down" }));
    await waitFor(() =>
      expect(sectionOrder(canvasElement).slice(0, 3)).toEqual([
        "favourites",
        "external",
        "circles",
      ]),
    );
  }}
/>
<Story
  name="Saved order with a hidden section"
  args={{
    story: "saved",
    theme: "dark",
    order: ["people", "agents", "circles"],
    hidden: ["external"],
  }}
/>
<Story
  name="Collapsed sections stay collapsed"
  args={{ story: "collapsed", theme: "dark", collapsed: ["circles", "agents"] }}
  play={async ({ canvasElement }) => {
    const circles = header(canvasElement, "circles");
    const chevron = circles.querySelector("svg");
    const label = circles.querySelector("span");

    await expect(chevron).not.toBeNull();
    await expect(label).not.toBeNull();
    if (!(chevron && label)) throw new Error("Section header is missing its chevron or label");

    await expect(label.getBoundingClientRect().right).toBeLessThan(
      chevron.getBoundingClientRect().left,
    );
    await expect(circles).toHaveAttribute("aria-expanded", "false");
    circles.focus();
    await userEvent.keyboard("{Enter}");
    await expect(circles).toHaveAttribute("aria-expanded", "true");
  }}
/>
<Story name="Loading" args={{ story: "loading", theme: "dark", loading: true }} />
<Story
  name="One section, nothing to move"
  args={{
    story: "single",
    theme: "dark",
    hidden: ["favourites", "external", "agents", "people"],
  }}
/>
<Story
  name="Phone drawer, long-press a header to move it"
  args={{ story: "phone", theme: "dark" }}
  globals={PHONE}
  play={async () => {
    const body = within(document.body);
    const drawer = await body.findByRole("dialog");
    const circles = header(drawer, "circles");
    const { left, top } = circles.getBoundingClientRect();
    const at = { clientX: left + 24, clientY: top + 12, pointerType: "touch", isPrimary: true };

    await fireEvent.pointerDown(circles, at);
    await new Promise((resolve) => setTimeout(resolve, LONG_PRESS_MS));
    await fireEvent.pointerUp(circles, at);
    await userEvent.click(await body.findByRole("button", { name: "Move down" }));
    await waitFor(() =>
      expect(sectionOrder(drawer).slice(0, 3)).toEqual(["favourites", "external", "circles"]),
    );
  }}
/>
