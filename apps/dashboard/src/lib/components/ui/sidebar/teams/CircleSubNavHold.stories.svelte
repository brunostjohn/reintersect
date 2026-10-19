<script module lang="ts">
  import type { CircleChatView } from "$lib/components/circleChat/shell/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { page } from "$app/state";
  import { circleChatViewPath } from "$lib/components/circleChat/shell/circleViews";
  import { storyPage } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import CircleSubNavPlayground from "./CircleSubNavPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circle sub-nav hold",
    component: CircleSubNavPlayground,
    args: { held: {} },
    parameters: { layout: "fullscreen", ...storyPage("conversations") },
  });

  const ORIGIN = "https://app.reintersect.com";
  const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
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

  interface AnimateCall {
    readonly element: Element;
    readonly properties: ReadonlyArray<string>;
  }

  const rowOf = (canvasElement: HTMLElement, slug: string) => {
    const row = canvasElement.querySelector<HTMLElement>(
      `[data-sidebar-activity="circle:team-${slug}"]`,
    );

    if (row === null) throw new Error(`Expected the ${slug} circle row`);

    return row;
  };

  const chevronOf = (canvasElement: HTMLElement, slug: string) =>
    within(rowOf(canvasElement, slug)).getByRole("button", {
      name: m.circle_chat_shell_nav_toggle({ name: NAMES[slug] ?? slug }),
    });

  const openCircles = (canvasElement: HTMLElement) =>
    Object.keys(NAMES).filter(
      (slug) => chevronOf(canvasElement, slug).getAttribute("aria-expanded") === "true",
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

  const toggle = (canvasElement: HTMLElement, slug: string) =>
    userEvent.click(chevronOf(canvasElement, slug));

  const settled = () =>
    new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

  const recordAnimations = () => {
    const original = Element.prototype.animate;
    const calls: AnimateCall[] = [];

    Element.prototype.animate = function recordAnimation(this: Element, keyframes, options) {
      const frames = Array.isArray(keyframes) ? keyframes : [];

      calls.push({
        element: this,
        properties: [...new Set(frames.flatMap((frame) => Object.keys(frame)))].filter(
          (key) => !["offset", "easing", "composite"].includes(key),
        ),
      });

      return original.call(this, keyframes, options);
    };

    return {
      calls,
      restore: () => {
        Element.prototype.animate = original;
      },
    };
  };

  const preferReducedMotion = () => {
    const original = window.matchMedia;

    window.matchMedia = (query: string) => {
      const list = original.call(window, query);

      if (query === REDUCED_MOTION) Object.defineProperty(list, "matches", { value: true });

      return list;
    };

    return () => {
      window.matchMedia = original;
    };
  };

  const autoOpens = async ({ canvasElement }: PlayContext) => {
    await expectOpen(canvasElement, ["product"]);

    visit("design");
    await expectOpen(canvasElement, ["design"]);

    leaveCircles();
    await expectOpen(canvasElement, []);
  };

  const chevronHolds = async ({ canvasElement }: PlayContext) => {
    await expectOpen(canvasElement, ["product"]);

    await toggle(canvasElement, "engineering");
    await expectOpen(canvasElement, ["product", "engineering"]);

    visit("design");
    await expectOpen(canvasElement, ["design", "engineering"]);

    leaveCircles();
    await expectOpen(canvasElement, ["engineering"]);
  };

  const holdUsedUp = async ({ canvasElement }: PlayContext) => {
    await toggle(canvasElement, "engineering");
    await expectOpen(canvasElement, ["product", "engineering"]);

    visit("engineering", "chat");
    await expectOpen(canvasElement, ["engineering"]);

    visit("engineering", "conversations");
    await expectOpen(canvasElement, ["engineering"]);

    visit("design");
    await expectOpen(canvasElement, ["design"]);
  };

  const chevronClosesCurrent = async ({ canvasElement }: PlayContext) => {
    await toggle(canvasElement, "product");
    await expectOpen(canvasElement, []);

    visitPath("/circles/product/conversations?display=table");
    await expectOpen(canvasElement, []);

    visit("design");
    await expectOpen(canvasElement, ["design"]);

    visit("product");
    await expectOpen(canvasElement, ["product"]);
  };

  const movesOnTheCompositor = async ({ canvasElement }: PlayContext) => {
    const recorder = recordAnimations();
    const engineering = rowOf(canvasElement, "engineering");

    try {
      await settled();
      await toggle(canvasElement, "engineering");
      await waitFor(() => expect(recorder.calls.length).toBeGreaterThan(0));

      const properties = new Set(recorder.calls.flatMap((call) => call.properties));
      const followers = recorder.calls.filter(({ element }) => !engineering.contains(element));

      await expect([...properties].sort()).toEqual(["opacity", "transform"]);
      await expect(followers.length).toBeGreaterThan(0);
      await expectOpen(canvasElement, ["product", "engineering"]);
    } finally {
      recorder.restore();
    }
  };

  const reducedMotionFades = async ({ canvasElement }: PlayContext) => {
    const restoreMotion = preferReducedMotion();
    const recorder = recordAnimations();
    const engineering = rowOf(canvasElement, "engineering");

    try {
      await settled();
      await toggle(canvasElement, "engineering");
      await waitFor(() => expect(recorder.calls.length).toBeGreaterThan(0));

      await expect(recorder.calls.every(({ element }) => engineering.contains(element))).toBe(true);
      await expect(recorder.calls.flatMap((call) => call.properties)).toEqual(["opacity"]);
      await expectOpen(canvasElement, ["product", "engineering"]);

      await toggle(canvasElement, "engineering");
      await expectOpen(canvasElement, ["product"]);
    } finally {
      recorder.restore();
      restoreMotion();
    }
  };
</script>

<Story name="Auto-opens the circle you are in" args={{ theme: "dark" }} play={autoOpens} />

<Story name="Chevron holds a circle open" args={{ theme: "dark" }} play={chevronHolds} />

<Story name="Hold is used up after a visit" args={{ theme: "light" }} play={holdUsedUp} />

<Story
  name="Chevron closes the current circle"
  args={{ theme: "dark" }}
  play={chevronClosesCurrent}
/>

<Story name="Motion stays on the compositor" args={{ theme: "dark" }} play={movesOnTheCompositor} />

<Story name="Reduced motion fades" args={{ theme: "light" }} play={reducedMotionFades} />
