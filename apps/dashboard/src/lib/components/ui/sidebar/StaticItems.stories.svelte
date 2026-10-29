<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, spyOn, waitFor, within } from "storybook/test";
  import StaticItemsPlayground from "./StaticItemsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Static items",
    component: StaticItemsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const STARTUP_IDLE_WAIT_MS = 3000;

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const settingsLink = (canvasElement: HTMLElement) =>
    within(canvasElement).findByRole("link", { name: m.common_labels_settings() });

  const storiesBadgeReads =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      const stories = await within(canvasElement).findByRole("link", { name: m.stories_title() });

      await waitFor(
        () =>
          expect(stories.closest("li")?.textContent?.replace(/\s+/g, "")).toBe(
            `${m.stories_title()}${label}`,
          ),
        { timeout: STARTUP_IDLE_WAIT_MS },
      );
    };

  const rightClickOpensSettingsInNewTab = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const settings = await settingsLink(canvasElement);
    const open = spyOn(window, "open").mockReturnValue(null);

    try {
      const { left, top, width, height } = settings.getBoundingClientRect();

      await fireEvent.contextMenu(settings, {
        clientX: left + width / 2,
        clientY: top + height / 2,
      });
      await fireEvent.click(
        await body.findByRole("menuitem", { name: m.common_actions_open_in_new_tab() }),
      );
      await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
      await expect(open).toHaveBeenCalledWith(
        new URL("/settings", window.location.origin),
        "_blank",
        "noopener",
      );
    } finally {
      open.mockRestore();
    }
  };

  const commandClickIsLeftToTheBrowser = async ({ canvasElement }: PlayContext) => {
    const settings = await settingsLink(canvasElement);
    const prevented: boolean[] = [];
    const record = (event: MouseEvent) => {
      prevented.push(event.defaultPrevented);
      event.preventDefault();
    };

    canvasElement.ownerDocument.addEventListener("click", record);

    try {
      await fireEvent.click(settings, { metaKey: true });
      await fireEvent.click(settings, { ctrlKey: true });
    } finally {
      canvasElement.ownerDocument.removeEventListener("click", record);
    }

    await expect(prevented).toEqual([false, false]);
  };
</script>

<Story name="Light" args={{ theme: "light" }} />
<Story name="Dark" args={{ theme: "dark" }} />
<Story name="Loading" args={{ theme: "light", loading: true }} />
<Story name="No drafts" args={{ theme: "light", drafts: 0 }} />
<Story
  name="Unread stories"
  args={{ theme: "light", unreadStories: 3 }}
  play={storiesBadgeReads("3")}
/>
<Story
  name="Unread stories capped at 99+"
  args={{ theme: "dark", unreadStories: 120 }}
  play={storiesBadgeReads("99+")}
/>
<Story name="Phone" args={{ theme: "light" }} globals={PHONE} />
<Story
  name="Right-click opens Settings in a new tab"
  args={{ theme: "light" }}
  play={rightClickOpensSettingsInNewTab}
/>
<Story
  name="Command-click on Settings is left to the browser"
  args={{ theme: "light" }}
  play={commandClickIsLeftToTheBrowser}
/>
