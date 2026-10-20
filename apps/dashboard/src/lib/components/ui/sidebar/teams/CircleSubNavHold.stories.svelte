<script module lang="ts">
  import type { CircleChatView } from "$lib/components/circleChat/shell/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import { page } from "$app/state";
  import { circleChatViewPath } from "$lib/components/circleChat/shell/circleViews";
  import { storyPage } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import CircleSubNavPlayground from "./CircleSubNavPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circle sub-nav navigation",
    component: CircleSubNavPlayground,
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        ...storyPage("conversations").sveltekit_experimental,
        hrefs: {
          "^/circles/": {
            asRegex: true,
            callback: (to: string) => Object.assign(page, { url: new URL(to, ORIGIN) }),
          },
        },
      },
    },
  });

  const ORIGIN = "https://app.reintersect.com";
  const NAMES: Readonly<Record<string, string>> = {
    product: "Product",
    design: "Design",
    engineering: "Engineering",
    launch: "Launch week",
    random: "Random",
  };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const rowOf = (canvasElement: HTMLElement, slug: string) => {
    const row = canvasElement.querySelector<HTMLElement>(
      `[data-sidebar-activity="circle:team-${slug}"]`,
    );

    if (row === null) throw new Error(`Expected the ${slug} circle row`);

    return row;
  };

  const circleLink = (canvasElement: HTMLElement, slug: string) => {
    const link = rowOf(canvasElement, slug).querySelector<HTMLAnchorElement>(
      "a[data-sidebar=menu-button]",
    );

    if (link === null) throw new Error(`Expected the ${slug} circle link`);

    return link;
  };

  const openCircles = (canvasElement: HTMLElement) =>
    Object.keys(NAMES).filter(
      (slug) => circleLink(canvasElement, slug).getAttribute("aria-expanded") === "true",
    );

  const shownCircles = (canvasElement: HTMLElement) =>
    Object.keys(NAMES).filter((slug) => {
      const content = rowOf(canvasElement, slug).querySelector<HTMLElement>(
        "[data-circle-sub-nav-content]",
      );

      return content !== null && !content.hidden;
    });

  const expectOpen = async (canvasElement: HTMLElement, slugs: ReadonlyArray<string>) => {
    await waitFor(() => expect(openCircles(canvasElement)).toEqual(slugs));
    await waitFor(() => expect(shownCircles(canvasElement)).toEqual(slugs));
  };

  const visitPath = (path: string) => {
    Object.assign(page, { url: new URL(`${ORIGIN}${path}`) });
  };

  const visit = (slug: string, view: CircleChatView = "conversations") =>
    visitPath(circleChatViewPath({ teamSlug: slug, view }));

  const leaveCircles = () => visitPath("/people");

  const navigate = async (canvasElement: HTMLElement, slug: string) => {
    await userEvent.click(circleLink(canvasElement, slug));
    await waitFor(() =>
      expect(page.url.pathname).toBe(circleChatViewPath({ teamSlug: slug, view: "chat" })),
    );
  };

  const followsCurrentCircle = async ({ canvasElement }: PlayContext) => {
    await expectOpen(canvasElement, ["product"]);

    visit("design");
    await expectOpen(canvasElement, ["design"]);

    leaveCircles();
    await expectOpen(canvasElement, []);
  };

  const circleClickHolds = async ({ canvasElement }: PlayContext) => {
    await expectOpen(canvasElement, ["product"]);

    await navigate(canvasElement, "engineering");
    await expectOpen(canvasElement, ["engineering"]);

    visit("design");
    await expectOpen(canvasElement, ["design"]);

    leaveCircles();
    await expectOpen(canvasElement, []);
  };

  const holdsAfterVisit = async ({ canvasElement }: PlayContext) => {
    await navigate(canvasElement, "engineering");
    await expectOpen(canvasElement, ["engineering"]);

    visit("engineering", "chat");
    await expectOpen(canvasElement, ["engineering"]);

    visit("engineering", "conversations");
    await expectOpen(canvasElement, ["engineering"]);

    visit("design");
    await expectOpen(canvasElement, ["design"]);
  };

  const circleClickClosesCurrent = async ({ canvasElement }: PlayContext) => {
    await navigate(canvasElement, "product");
    await expectOpen(canvasElement, ["product"]);
    visitPath("/circles/product/conversations?display=table");
    await expectOpen(canvasElement, ["product"]);
    visit("design");
    await expectOpen(canvasElement, ["design"]);
    visit("product");
    await expectOpen(canvasElement, ["product"]);
  };
</script>

<Story
  name="Only the current circle stays expanded"
  args={{ theme: "dark" }}
  play={followsCurrentCircle}
/>

<Story
  name="Circle click switches the expanded circle"
  args={{ theme: "dark" }}
  play={circleClickHolds}
/>

<Story
  name="Current circle stays expanded across its views"
  args={{ theme: "light" }}
  play={holdsAfterVisit}
/>

<Story
  name="Circle click keeps the current circle expanded"
  args={{ theme: "dark" }}
  play={circleClickClosesCurrent}
/>
