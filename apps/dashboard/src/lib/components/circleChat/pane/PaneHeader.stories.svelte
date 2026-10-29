<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import {
    PANE_STORIES_ONE,
    PANE_STORIES_SEVERAL,
  } from "$lib/components/stories/pane/paneStoryLineFixtures";
  import PaneActionsPlayground from "./PaneActionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane header",
    component: PaneActionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };
  const TALL = { scenario: "longHistory", resources: 2, run: true } as const;
  const SETTLE_TIMEOUT = { timeout: 4000 };
  const SETTLE_MS = 400;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const liveHeader = (canvasElement: HTMLElement) =>
    canvasElement.ownerDocument.querySelector<HTMLElement>("[data-circle-pane-header]");

  const opacityOf = (element: HTMLElement | null | undefined) =>
    element ? Number(getComputedStyle(element).opacity) : 0;

  const barOpacity = (canvasElement: HTMLElement) => {
    const bar = canvasElement.ownerDocument.querySelector<HTMLElement>(
      "[data-pane-header-layout='bar']",
    );
    const content = bar?.querySelector<HTMLElement>("[data-pane-collapse-part='bar']");

    return opacityOf(bar) * opacityOf(content);
  };

  const expectLayout = (canvasElement: HTMLElement, layout: "full" | "bar") =>
    waitFor(() => {
      expect(liveHeader(canvasElement)?.dataset.paneHeaderLayout).toBe(layout);
      if (layout === "bar") expect(barOpacity(canvasElement)).toBeGreaterThan(0.5);
    }, SETTLE_TIMEOUT);

  const paneScroll = async ({ canvasElement }: PlayContext) => {
    const scroll = await waitFor(() => {
      const element = canvasElement.ownerDocument.querySelector<HTMLElement>(
        "[data-circle-pane-scroll]",
      );

      expect(element?.querySelector("[data-vrow-key]")).toBeTruthy();

      return element;
    }, SETTLE_TIMEOUT);

    await pause(SETTLE_MS);

    return scroll;
  };

  const scrollTo = (scroll: HTMLElement, top: number) => {
    scroll.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, deltaY: top - scroll.scrollTop }),
    );
    scroll.scrollTop = top;
  };

  const pinnedAtTheNewest = async (context: PlayContext) => {
    await paneScroll(context);
    await expectLayout(context.canvasElement, "bar");
  };

  const fullAtTheTop = async (context: PlayContext) => {
    const scroll = await paneScroll(context);

    if (!scroll) return;

    scrollTo(scroll, 0);
    await expectLayout(context.canvasElement, "full");
  };

  const collapseGeometry = (canvasElement: HTMLElement) => {
    const page = canvasElement.ownerDocument;
    const top = page.querySelector<HTMLElement>("[data-circle-pane-top]")?.offsetHeight ?? 0;
    const bar =
      page.querySelector<HTMLElement>("[data-pane-collapse-part='bar']")?.offsetHeight ?? 0;
    const end = top - bar - 1;

    return { end, span: Math.min(80, end * 0.8) };
  };

  const scrubbedTo =
    (stop: (geometry: ReturnType<typeof collapseGeometry>) => number, layout: "full" | "bar") =>
    async (context: PlayContext) => {
      const scroll = await paneScroll(context);

      if (!scroll) return;

      scrollTo(scroll, 0);
      await expectLayout(context.canvasElement, "full");
      await pause(SETTLE_MS);
      scrollTo(scroll, Math.round(stop(collapseGeometry(context.canvasElement))));
      await expectLayout(context.canvasElement, layout);
    };

  const pinsAgainLeavingTheTop = scrubbedTo(({ end }) => end + 1, "bar");
  const rowsDissolving = scrubbedTo(({ end, span }) => (end - span) / 2, "full");
  const titleSettling = scrubbedTo(({ end, span }) => end - span * 0.7, "full");
  const handingOff = scrubbedTo(({ end, span }) => end - span * 0.2 + 4, "bar");

  const titleGoesToTheTop = async (context: PlayContext) => {
    await pinnedAtTheNewest(context);

    const title = liveHeader(context.canvasElement)?.querySelector<HTMLElement>(
      "[data-pane-header-top]",
    );

    if (!title) return;

    await userEvent.click(title);
    await expectLayout(context.canvasElement, "full");
  };

  const sectionsFromTheSummary = async (context: PlayContext) => {
    await pinnedAtTheNewest(context);

    const summary = liveHeader(context.canvasElement)?.querySelector<HTMLElement>(
      "[data-pane-header-summary]",
    );

    if (!summary) return;

    await userEvent.click(summary);
    await waitFor(
      () =>
        expect(
          liveHeader(context.canvasElement)?.querySelector("[data-circle-pane-sections]"),
        ).toBeTruthy(),
      SETTLE_TIMEOUT,
    );
  };

  const fitsOnTheFullHeader = async (context: PlayContext) => {
    await paneScroll(context);
    await expectLayout(context.canvasElement, "full");
  };

  const hidesTheStatus = (layout: "full" | "bar") => async (context: PlayContext) => {
    await paneScroll(context);
    await expectLayout(context.canvasElement, layout);
    await expect(liveHeader(context.canvasElement)?.querySelector("[data-status-chip]")).toBeNull();
  };

  const hidesTheLine = async (context: PlayContext) => {
    await fitsOnTheFullHeader(context);

    const header = liveHeader(context.canvasElement);

    await expect(header?.querySelector("[data-smart-line-text]")).toBeNull();
    await expect(header?.querySelector("[data-smart-line-pending]")).toBeNull();
    await expect(header?.querySelector("[data-status-chip]")).not.toBeNull();
  };

  const pendingLine = (canvasElement: HTMLElement) =>
    liveHeader(canvasElement)?.querySelector("[data-smart-line-pending]");

  const createsTheDescription = async (context: PlayContext) => {
    await fitsOnTheFullHeader(context);
    await waitFor(
      () =>
        expect(pendingLine(context.canvasElement)?.textContent?.trim()).toBe(
          m.circle_chat_smart_line_pending(),
        ),
      SETTLE_TIMEOUT,
    );
  };

  const laneHidesTheScrollbar = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const page = canvasElement.ownerDocument;
      const scroll = page.querySelector<HTMLElement>("[data-circle-pane-scroll]");
      const top = page.querySelector<HTMLElement>("[data-circle-pane-top]");
      const lane = page.querySelector<HTMLElement>("[data-circle-pane-lane]");
      const rootTop = scroll?.getBoundingClientRect().top ?? 0;
      const headerBottom = top?.getBoundingClientRect().bottom ?? 0;
      const gutter = scroll ? scroll.offsetWidth - scroll.clientWidth : 0;

      expect(lane).toBeTruthy();
      expect(lane?.offsetWidth ?? 0).toBeGreaterThanOrEqual(gutter);
      expect(
        Math.abs((lane?.getBoundingClientRect().bottom ?? 0) - Math.max(rootTop, headerBottom)),
      ).toBeLessThanOrEqual(1);
    }, SETTLE_TIMEOUT);

  const withLane =
    (play: (context: PlayContext) => Promise<void>) => async (context: PlayContext) => {
      await play(context);
      await laneHidesTheScrollbar(context.canvasElement);
    };

  const showsTheStoryLine = async (context: PlayContext) => {
    await fitsOnTheFullHeader(context);
    await waitFor(
      () =>
        expect(
          liveHeader(context.canvasElement)?.querySelector("[data-pane-story-line]"),
        ).toBeTruthy(),
      SETTLE_TIMEOUT,
    );
  };

  const offersStartAStory = async (context: PlayContext) => {
    await fitsOnTheFullHeader(context);

    const menu = liveHeader(context.canvasElement)?.querySelector<HTMLElement>(
      "[data-conversation-menu]",
    );

    if (!menu) return;

    await userEvent.click(menu);
    await expect(
      await within(context.canvasElement.ownerDocument.body).findByText(m.stories_start()),
    ).toBeVisible();
  };

  const leavesTheLineOut = async (context: PlayContext) => {
    await fitsOnTheFullHeader(context);
    await waitFor(
      () => expect(liveHeader(context.canvasElement)?.querySelector("h2")).toBeTruthy(),
      SETTLE_TIMEOUT,
    );
    await expect(pendingLine(context.canvasElement)).toBeNull();
  };
</script>

<Story
  name="Bar pinned at the newest message, dark"
  args={{ theme: "dark", ...TALL }}
  play={pinnedAtTheNewest}
/>

<Story
  name="Bar pinned at the newest message, light"
  args={{ theme: "light", ...TALL }}
  play={pinnedAtTheNewest}
/>

<Story name="Full header at the top, dark" args={{ theme: "dark", ...TALL }} play={fullAtTheTop} />

<Story
  name="Full header at the top, light"
  args={{ theme: "light", ...TALL }}
  play={fullAtTheTop}
/>

<Story
  name="Leaving the top pins the bar again, dark"
  args={{ theme: "dark", ...TALL }}
  play={pinsAgainLeavingTheTop}
/>

<Story
  name="Collapse, scrub from the top, dark"
  args={{ theme: "dark", ...TALL }}
  play={fullAtTheTop}
/>

<Story
  name="Collapse, scrub from the top, light"
  args={{ theme: "light", ...TALL }}
  play={fullAtTheTop}
/>

<Story
  name="Scrollbar starts below the full header, dark"
  args={{ theme: "dark", ...TALL }}
  play={withLane(fullAtTheTop)}
/>

<Story
  name="Scrollbar starts below the full header, light"
  args={{ theme: "light", ...TALL }}
  play={withLane(fullAtTheTop)}
/>

<Story
  name="Scrollbar follows the header mid-collapse, dark"
  args={{ theme: "dark", ...TALL }}
  play={withLane(titleSettling)}
/>

<Story
  name="Scrollbar starts below the bar, dark"
  args={{ theme: "dark", ...TALL }}
  play={withLane(pinnedAtTheNewest)}
/>

<Story
  name="Scrollbar starts below the bar, light"
  args={{ theme: "light", ...TALL }}
  play={withLane(pinnedAtTheNewest)}
/>

<Story
  name="Mid-collapse, rows dissolving, dark"
  args={{ theme: "dark", ...TALL }}
  play={rowsDissolving}
/>

<Story
  name="Mid-collapse, title settling, dark"
  args={{ theme: "dark", ...TALL }}
  play={titleSettling}
/>

<Story
  name="Mid-collapse, title settling, light"
  args={{ theme: "light", ...TALL }}
  play={titleSettling}
/>

<Story
  name="Mid-collapse, handing off to the bar, dark"
  args={{ theme: "dark", ...TALL }}
  play={handingOff}
/>

<Story
  name="Bar title goes back to the top, dark"
  args={{ theme: "dark", ...TALL }}
  play={titleGoesToTheTop}
/>

<Story
  name="Bar summary opens the sections, dark"
  args={{ theme: "dark", ...TALL }}
  play={sectionsFromTheSummary}
/>

<Story
  name="Not engaged yet, bar with no status, dark"
  args={{ theme: "dark", ...TALL, notEngaged: true }}
  play={hidesTheStatus("bar")}
/>

<Story
  name="Not engaged yet, bar with no status, light"
  args={{ theme: "light", ...TALL, notEngaged: true }}
  play={hidesTheStatus("bar")}
/>

<Story
  name="Not engaged yet, full header with no status, dark"
  args={{ theme: "dark", scenario: "short", notEngaged: true }}
  play={hidesTheStatus("full")}
/>

<Story
  name="Phone, not engaged yet, bar with no status, dark"
  args={{ theme: "dark", ...TALL, notEngaged: true }}
  globals={PHONE}
  play={hidesTheStatus("bar")}
/>

<Story
  name="Line not worth showing, full header with no line, dark"
  args={{ theme: "dark", scenario: "short", lineHidden: true }}
  play={hidesTheLine}
/>

<Story
  name="Line not worth showing, full header with no line, light"
  args={{ theme: "light", scenario: "short", lineHidden: true }}
  play={hidesTheLine}
/>

<Story
  name="Phone, line not worth showing, full header with no line, dark"
  args={{ theme: "dark", scenario: "short", lineHidden: true }}
  globals={PHONE}
  play={hidesTheLine}
/>

<Story
  name="Short conversation opens on the full header, dark"
  args={{ theme: "dark", scenario: "short", resources: 2, run: true }}
  play={fitsOnTheFullHeader}
/>

<Story
  name="Phone, bar pinned at the newest message, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={pinnedAtTheNewest}
/>

<Story
  name="Phone, bar pinned at the newest message, light"
  args={{ theme: "light", ...TALL }}
  globals={PHONE}
  play={pinnedAtTheNewest}
/>

<Story
  name="Phone, full header at the top, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={fullAtTheTop}
/>

<Story
  name="Phone, collapse, scrub from the top, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={fullAtTheTop}
/>

<Story
  name="Phone, scrollbar starts below the full header, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={withLane(fullAtTheTop)}
/>

<Story
  name="Phone, mid-collapse, title settling, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={titleSettling}
/>

<Story
  name="Phone, bar title goes back to the top, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={titleGoesToTheTop}
/>

<Story
  name="Phone, bar summary opens the sections, dark"
  args={{ theme: "dark", ...TALL }}
  globals={PHONE}
  play={sectionsFromTheSummary}
/>

<Story
  name="Creating description, dark"
  args={{ theme: "dark", scenario: "short", describing: "pending" }}
  play={createsTheDescription}
/>

<Story
  name="Creating description, light"
  args={{ theme: "light", scenario: "short", describing: "pending" }}
  play={createsTheDescription}
/>

<Story
  name="Phone, creating description, dark"
  args={{ theme: "dark", scenario: "short", describing: "pending" }}
  globals={PHONE}
  play={createsTheDescription}
/>

<Story
  name="No description after the window, dark"
  args={{ theme: "dark", scenario: "short", describing: "expired" }}
  play={leavesTheLineOut}
/>

<Story
  name="Part of a story, full header, dark"
  args={{ theme: "dark", scenario: "short", stories: PANE_STORIES_ONE }}
  play={showsTheStoryLine}
/>

<Story
  name="Part of a story, full header, light"
  args={{ theme: "light", scenario: "short", stories: PANE_STORIES_ONE }}
  play={showsTheStoryLine}
/>

<Story
  name="Part of several stories, full header, dark"
  args={{ theme: "dark", scenario: "short", resources: 2, stories: PANE_STORIES_SEVERAL }}
  play={showsTheStoryLine}
/>

<Story
  name="Phone, part of a story, full header, dark"
  args={{ theme: "dark", scenario: "short", stories: PANE_STORIES_ONE }}
  globals={PHONE}
  play={showsTheStoryLine}
/>

<Story
  name="Menu offers Start a story, dark"
  args={{ theme: "dark", scenario: "short" }}
  play={offersStartAStory}
/>

<Story
  name="Menu offers Start a story, light"
  args={{ theme: "light", scenario: "short" }}
  play={offersStartAStory}
/>
