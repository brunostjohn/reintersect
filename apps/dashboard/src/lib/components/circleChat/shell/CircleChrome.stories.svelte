<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import { PANEL_MIN_PERCENT } from "$lib/preferences/conversationPanel.svelte";
  import CircleChromePlayground from "./CircleChromePlayground.svelte";
  import { circleChatViewRouteId } from "./circleViews";
  import {
    STORY_CIRCLE_SLUG,
    STORY_TEAM_MEMBERS,
    storyPage,
    topbarActionOrder,
  } from "./shellStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chrome",
    component: CircleChromePlayground,
    parameters: { layout: "fullscreen", ...storyPage("chat") },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const ABOUT_PAGE = {
    sveltekit_experimental: {
      state: {
        page: {
          url: new URL(`https://app.reintersect.com/circles/${STORY_CIRCLE_SLUG}?about`),
          params: { slug: STORY_CIRCLE_SLUG },
          route: { id: circleChatViewRouteId("chat") },
        },
      },
    },
  };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const showsMemberCount =
    (count: number) =>
    async ({ canvasElement }: PlayContext) => {
      const canvas = within(canvasElement);
      const members = await waitFor(() =>
        canvas.getByRole("link", { name: m.circle_chat_shell_topbar_members({ count }) }),
      );

      await expect(members).toHaveTextContent(String(count));
    };

  const opensAbout = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(canvasElement.querySelector("[data-circle-about]")).not.toBeNull());
    await expect(
      within(canvasElement).getByRole("button", {
        name: m.circle_about_label({ name: "Product" }),
      }),
    ).toHaveAttribute("aria-expanded", "true");

    const pane = canvasElement
      .querySelector('[data-circle-pane-host="about"]')
      ?.closest<HTMLElement>("[data-pane]");

    await expect(Number(pane?.style.flexGrow)).toBe(PANEL_MIN_PERCENT);
  };

  const leadsWithBookmarks = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(topbarActionOrder(canvasElement)).toEqual(["members", "bookmarks", "about"]),
    );
  };

  const opensAppStreams = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const link = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLAnchorElement>(
        'a[data-circle-view="apps"][href="/circles/product/app-streams"]',
      );

      if (found === null) throw new Error("Expected App streams in the sidebar");

      return found;
    });

    await expect(link.getAttribute("aria-current")).toBe("page");
    await waitFor(() =>
      expect(canvas.getByRole("region", { name: m.circles_apps_label() })).toBeTruthy(),
    );
  };
</script>

<Story
  name="Chat, dark"
  args={{ theme: "dark" }}
  play={showsMemberCount(STORY_TEAM_MEMBERS.length + 1)}
/>

<Story
  name="Chat while only peeking, dark"
  args={{ theme: "dark", peeking: true }}
  play={showsMemberCount(STORY_TEAM_MEMBERS.length)}
/>

<Story name="Chat, light" args={{ theme: "light" }} />

<Story name="Chat on a phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Chat on a phone, light" args={{ theme: "light" }} globals={PHONE} />

<Story
  name="Conversations, dark"
  args={{ theme: "dark", view: "conversations" }}
  parameters={storyPage("conversations")}
  play={leadsWithBookmarks}
/>

<Story
  name="Board, light"
  args={{ theme: "light", view: "board" }}
  parameters={storyPage("board")}
/>

<Story name="Table, dark" args={{ theme: "dark", view: "table" }} parameters={storyPage("table")} />

<Story
  name="Files, light"
  args={{ theme: "light", view: "files" }}
  parameters={storyPage("files")}
  play={leadsWithBookmarks}
/>

<Story
  name="App streams, dark"
  args={{ theme: "dark", view: "apps" }}
  parameters={storyPage("apps")}
  play={opensAppStreams}
/>

<Story
  name="App streams, light"
  args={{ theme: "light", view: "apps" }}
  parameters={storyPage("apps")}
/>

<Story
  name="App streams on a phone, dark"
  args={{ theme: "dark", view: "apps" }}
  parameters={storyPage("apps")}
  globals={PHONE}
/>

<Story
  name="Board on a phone, dark"
  args={{ theme: "dark", view: "board" }}
  parameters={storyPage("board")}
  globals={PHONE}
/>

<Story name="Empty circle, light" args={{ theme: "light", state: "empty" }} />

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Error, dark" args={{ theme: "dark", state: "error" }} />

<Story name="About open, dark" args={{ theme: "dark" }} parameters={ABOUT_PAGE} play={opensAbout} />

<Story name="About open, light" args={{ theme: "light" }} parameters={ABOUT_PAGE} />

<Story
  name="About open on a phone, dark"
  args={{ theme: "dark" }}
  parameters={ABOUT_PAGE}
  globals={PHONE}
/>
