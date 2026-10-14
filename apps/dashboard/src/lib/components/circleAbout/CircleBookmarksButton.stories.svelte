<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleBookmarksButtonPlayground from "./CircleBookmarksButtonPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle about/Header bookmarks",
    component: CircleBookmarksButtonPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const opensPopover = async ({ canvasElement }: PlayContext) => {
    const button = within(canvasElement).getByRole("button", {
      name: m.circle_about_bookmarks_count({ count: 5 }),
    });

    await userEvent.click(button);
    await waitFor(() =>
      expect(document.querySelector("[data-circle-bookmarks-popover]")).not.toBeNull(),
    );
  };

  const expandsFolderInline = async ({ canvasElement }: PlayContext) => {
    const list = canvasElement.querySelector<HTMLElement>("[data-circle-bookmarks-story-list]");
    const folder = within(list ?? canvasElement).getByRole("button", { name: /Team docs/ });

    await userEvent.click(folder);
    await expect(folder).toHaveAttribute("aria-expanded", "true");
    await expect(
      within(list ?? canvasElement).getByRole("link", { name: /Roadmap/ }),
    ).toBeVisible();
  };
</script>

<Story name="Populated, dark" args={{ theme: "dark" }} play={opensPopover} />

<Story name="Populated, light" args={{ theme: "light" }} play={expandsFolderInline} />

<Story name="Empty, can add, dark" args={{ theme: "dark", state: "empty" }} />

<Story name="Empty, can't add, light" args={{ theme: "light", state: "empty", admin: false }} />

<Story name="Read only, dark" args={{ theme: "dark", admin: false }} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone empty, light" args={{ theme: "light", state: "empty" }} globals={PHONE} />
