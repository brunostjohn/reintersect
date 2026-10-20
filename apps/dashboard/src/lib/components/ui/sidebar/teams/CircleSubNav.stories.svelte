<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import { storyPage } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import CircleSubNavPlayground from "./CircleSubNavPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circle sub-nav",
    component: CircleSubNavPlayground,
    parameters: { layout: "fullscreen", ...storyPage("conversations") },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const appStreamsLink = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const link = canvasElement.querySelector<HTMLAnchorElement>(
        'a[data-circle-view="apps"][href="/circles/product/app-streams"]',
      );

      if (link === null) throw new Error("Expected the App streams view in Product");

      return link;
    });

  const offersAppStreams = async ({ canvasElement }: PlayContext) => {
    const link = await appStreamsLink(canvasElement);

    const row = link.closest("[data-sidebar-activity]");
    const parent = row?.querySelector<HTMLElement>("[data-sidebar=menu-item]");

    if (!parent) throw new Error("Expected the parent circle button");

    await waitFor(() =>
      expect(
        Math.abs(link.getBoundingClientRect().right - parent.getBoundingClientRect().right),
      ).toBeLessThan(1),
    );
    await expect(link.getAttribute("aria-current")).toBeNull();
    await expect(within(link).getByText(m.circles_apps_nav_unseen({ count: "5" }))).toBeTruthy();
  };

  const marksAppStreams = async ({ canvasElement }: PlayContext) => {
    const link = await appStreamsLink(canvasElement);

    await expect(link.getAttribute("aria-current")).toBe("page");
  };

  const keepsMutedBellOnParent = async ({ canvasElement }: PlayContext) => {
    const row = await waitFor(() => {
      const random = canvasElement.querySelector<HTMLElement>(
        '[data-sidebar-activity="circle:team-random"]',
      );

      if (random === null) throw new Error("Expected the Random circle row");

      return random;
    });

    await waitFor(() =>
      expect(row.querySelector("[data-circle-sub-nav-content]:not([hidden])")).not.toBeNull(),
    );
    await expect(
      within(row).getByLabelText(m.common_status_notifications_muted()),
    ).toBeInTheDocument();
    await expect(row.querySelector("[data-chat-unread]")).toBeNull();
  };
</script>

<Story name="Populated, dark" args={{ theme: "dark" }} play={offersAppStreams} />

<Story name="Populated, light" args={{ theme: "light" }} />

<Story name="On Chat, dark" args={{ theme: "dark" }} parameters={storyPage("chat")} />

<Story
  name="On App streams, dark"
  args={{ theme: "dark" }}
  parameters={storyPage("apps")}
  play={marksAppStreams}
/>

<Story
  name="On App streams, light"
  args={{ theme: "light" }}
  parameters={storyPage("apps")}
  play={marksAppStreams}
/>

<Story
  name="Current muted circle, dark"
  args={{ theme: "dark" }}
  parameters={{ sveltekit_experimental: { state: { page: { url: new URL("https://app.reintersect.com/circles/random") } } } }}
  play={keepsMutedBellOnParent}
/>

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, light" args={{ theme: "light" }} globals={PHONE} />

<Story name="Counts loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Counts failed, light" args={{ theme: "light", state: "error" }} />

<Story name="Nothing waiting, dark" args={{ theme: "dark", state: "empty" }} />
