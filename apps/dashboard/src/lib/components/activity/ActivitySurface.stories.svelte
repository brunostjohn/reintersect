<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ActivitySurfacePlayground from "./ActivitySurfacePlayground.svelte";
  import {
    ACTIVITY_LIST_WIDTH_DEFAULT_PX,
    ACTIVITY_LIST_WIDTH_MAX_PX,
    ACTIVITY_LIST_WIDTH_MIN_PX,
    ACTIVITY_LIST_WIDTH_STEP_PX,
  } from "./activityListWidth";
  import {
    CHAT_REPLY_ID,
    CHAT_REPLY_MESSAGE_ID,
    FILED_CHAT_REPLY_ID,
    FILED_CHAT_REPLY_MESSAGE_ID,
    FILED_CHAT_REPLY_TITLE,
    RATE_LIMITS_ID,
    STORY_CIRCLE_NAME,
  } from "./activityStoryFixtures";
  import {
    MOVE_REQUEST_ID,
    MOVE_REQUEST_TITLE,
    PROMISE_DONE_ID,
    PROMISE_LOADING_ID,
    PROMISE_LOADING_TITLE,
    PROMISE_NO_LINK_ID,
    PROMISE_OPEN_HREF,
    PROMISE_OPEN_ID,
    PROMISE_OVERDUE_ID,
    PROMISE_PROBABLE_ID,
    PROMISE_REINTERSECT_ID,
    PROMISE_THEIRS_ID,
  } from "./activitySubjectStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Activity/Activity",
    component: ActivitySurfacePlayground,
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          desktop1280: {
            name: "Desktop 1280 x 900",
            styles: { width: "1280px", height: "900px" },
            type: "desktop",
          },
        },
      },
    },
  });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const TABLET = { viewport: { value: "tablet", isRotated: false } };
  const DESKTOP = { viewport: { value: "desktop1280", isRotated: false } };
  const SETTLE = { timeout: 6000 };
  const WIDTH_TOLERANCE_PX = 2;
  const SAVED_LIST_WIDTH_PX = 440;

  const atUrl = (search: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/activity${search}`) } },
    },
  });

  const rowOf = (canvasElement: HTMLElement, id: string) =>
    waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>(`[data-activity-row="${id}"]`);

      expect(row).not.toBeNull();

      return row as HTMLElement;
    }, SETTLE);

  const keyboardMoves = async ({ canvasElement }: PlayContext) => {
    const first = await rowOf(canvasElement, "activity-pricing-call");

    first.focus();
    await userEvent.keyboard("j");
    await waitFor(
      () => expect(document.activeElement?.getAttribute("data-activity-row")).toBe(RATE_LIMITS_ID),
      SETTLE,
    );
  };

  const tabOf = (canvasElement: HTMLElement, tab: string) =>
    waitFor(() => {
      const button = canvasElement.querySelector<HTMLElement>(`[data-activity-tab="${tab}"]`);

      expect(button).not.toBeNull();

      return button as HTMLElement;
    }, SETTLE);

  const arrowKeysSwitchTabs = async ({ canvasElement }: PlayContext) => {
    const needsYou = await tabOf(canvasElement, "needsYou");
    const worthKnowing = await tabOf(canvasElement, "worthKnowing");

    needsYou.focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(worthKnowing.getAttribute("aria-selected")).toBe("true"), SETTLE);
    expect(document.activeElement).toBe(worthKnowing);
    await rowOf(canvasElement, "activity-agent-done-claude");
  };

  const liveHostOf = (canvasElement: HTMLElement, kind: string) =>
    waitFor(() => {
      const host = canvasElement.querySelector<HTMLElement>(`[data-activity-live="${kind}"]`);

      expect(host).not.toBeNull();

      return host as HTMLElement;
    }, SETTLE);

  const textOf = (row: HTMLElement, part: string) =>
    row.querySelector(`[data-row-${part}]`)?.textContent?.trim() ?? "";

  const unfiledChatMessageOpensTheCircleChat = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, CHAT_REPLY_ID);

    expect(textOf(row, "title")).toBe(STORY_CIRCLE_NAME);
    expect(textOf(row, "reason")).not.toContain(STORY_CIRCLE_NAME);
    expect(row.textContent).not.toContain(m.activity_untitled());

    const host = await liveHostOf(canvasElement, "chatMessage");

    expect(host.querySelector("[data-circle-chat-view]")).not.toBeNull();
  };

  const filedChatMessageOpensItsConversation = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, FILED_CHAT_REPLY_ID);

    expect(textOf(row, "title")).toBe(FILED_CHAT_REPLY_TITLE);
    expect(textOf(row, "reason")).toContain(STORY_CIRCLE_NAME);

    const host = await liveHostOf(canvasElement, "conversation");

    expect(host.querySelector("[data-circle-pane]")).not.toBeNull();
  };

  const promisePaneOf = (canvasElement: HTMLElement, status: string) =>
    waitFor(() => {
      const pane = canvasElement.querySelector<HTMLElement>(`[data-activity-promise="${status}"]`);

      expect(pane).not.toBeNull();

      return pane as HTMLElement;
    }, SETTLE);

  const openPromiseShowsWhatAndWhere = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");

    expect(pane.querySelector('[data-promise-due="due"]')).not.toBeNull();
    expect(pane.querySelector('[data-promise-people="to"]')).not.toBeNull();
    expect(pane.querySelector('[data-promise-source="dm"]')?.getAttribute("href")).toBe(
      PROMISE_OPEN_HREF,
    );
    expect(pane.querySelectorAll("[data-promise-actions] button")).toHaveLength(2);
  };

  const overduePromiseSaysSo = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");

    expect(pane.querySelector('[data-promise-due="overdue"]')).not.toBeNull();
    expect(pane.querySelector('[data-promise-source="circleChat"]')).not.toBeNull();
  };

  const closedPromiseHasNoActions = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "done");

    expect(pane.querySelector('[data-promise-closed="person"]')).not.toBeNull();
    expect(pane.querySelector("[data-promise-actions]")).toBeNull();
  };

  const reintersectSaysWhy = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "dropped");

    expect(
      pane.querySelector('[data-promise-closed="reintersect"] [data-promise-why-reason]'),
    ).not.toBeNull();
  };

  const unlinkedPromiseKeepsItsActions = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");

    expect(pane.querySelector("[data-promise-source]")).toBeNull();
    expect(pane.querySelector("[data-promise-actions]")).not.toBeNull();
  };

  const loadingPromiseKeepsItsTitle = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, PROMISE_LOADING_ID);
    const pane = await promisePaneOf(canvasElement, "loading");

    expect(textOf(row, "title")).toBe(PROMISE_LOADING_TITLE);
    expect(pane.querySelector("h2")?.textContent?.trim()).toBe(PROMISE_LOADING_TITLE);
  };

  const markDoneClosesThePromise = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const pane = await promisePaneOf(canvasElement, "open");
    const markDone = pane.querySelector<HTMLElement>("[data-promise-actions] button");

    if (markDone) await userEvent.click(markDone);
    await waitFor(
      () =>
        expect(canvasElement.querySelector(`[data-activity-row="${PROMISE_OPEN_ID}"]`)).toBeNull(),
      SETTLE,
    );
    await userEvent.click(await canvas.findByRole("button", { name: m.common_actions_undo() }));
    await rowOf(canvasElement, PROMISE_OPEN_ID);
  };

  const guessedVoiceSaysProbably = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");
    const people = pane.querySelector<HTMLElement>('[data-promise-people="to"]');

    expect(people?.dataset.promiseProbable).toBe("");
    expect(people?.textContent).toContain(m.activity_promise_probably_to({ names: "Theo" }));
    expect(pane.querySelectorAll("[data-promise-actions] button")).toHaveLength(2);
  };

  const theirPromiseStaysAPreview = async ({ canvasElement }: PlayContext) => {
    await rowOf(canvasElement, PROMISE_THEIRS_ID);
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector('[data-activity-mode="preview"] [data-activity-preview]'),
        ).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector('[data-activity-live="promise"]')).toBeNull();
  };

  const moveRequestIsNamed = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, MOVE_REQUEST_ID);

    await waitFor(() => expect(textOf(row, "title")).toBe(MOVE_REQUEST_TITLE), SETTLE);
    expect(row.textContent).not.toContain(m.activity_untitled());
  };

  const widthOf = (canvasElement: HTMLElement, selector: string) =>
    canvasElement.querySelector<HTMLElement>(selector)?.getBoundingClientRect().width ?? 0;

  const expectListWidth = (canvasElement: HTMLElement, width: number) =>
    waitFor(
      () =>
        expect(
          Math.abs(widthOf(canvasElement, "[data-activity-list-pane]") - width),
        ).toBeLessThanOrEqual(WIDTH_TOLERANCE_PX),
      SETTLE,
    );

  const resizeHandleOf = (canvasElement: HTMLElement) =>
    within(canvasElement).queryByRole("separator", { name: m.activity_resize_handle() });

  const keyboardResizesTheList = async ({ canvasElement }: PlayContext) => {
    await rowOf(canvasElement, RATE_LIMITS_ID);
    await expectListWidth(canvasElement, ACTIVITY_LIST_WIDTH_DEFAULT_PX);

    const handle = resizeHandleOf(canvasElement);

    expect(handle).not.toBeNull();
    handle?.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expectListWidth(
      canvasElement,
      ACTIVITY_LIST_WIDTH_DEFAULT_PX + 2 * ACTIVITY_LIST_WIDTH_STEP_PX,
    );
    await userEvent.keyboard("{End}");
    await expectListWidth(canvasElement, ACTIVITY_LIST_WIDTH_MAX_PX);
    await userEvent.keyboard("{Home}");
    await expectListWidth(canvasElement, ACTIVITY_LIST_WIDTH_MIN_PX);
  };

  const savedWidthComesBack = async ({ canvasElement }: PlayContext) => {
    await rowOf(canvasElement, RATE_LIMITS_ID);
    await expectListWidth(canvasElement, SAVED_LIST_WIDTH_PX);
    expect(resizeHandleOf(canvasElement)).not.toBeNull();
  };

  const tabletKeepsTheFixedList = async ({ canvasElement }: PlayContext) => {
    await rowOf(canvasElement, RATE_LIMITS_ID);
    await expectListWidth(canvasElement, ACTIVITY_LIST_WIDTH_DEFAULT_PX);
    expect(resizeHandleOf(canvasElement)).toBeNull();
  };

  const phoneKeepsTheFullWidthList = async ({ canvasElement }: PlayContext) => {
    await rowOf(canvasElement, "activity-pricing-call");
    await expectListWidth(canvasElement, widthOf(canvasElement, "[data-activity]"));
    expect(resizeHandleOf(canvasElement)).toBeNull();
  };

  const doneThenUndo = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, "activity-pricing-call");

    const [done] = await waitFor(
      () => canvas.getAllByRole("button", { name: m.common_actions_done() }),
      SETTLE,
    );

    if (done) await userEvent.click(done);
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector('[data-activity-row="activity-pricing-call"]'),
        ).toBeNull(),
      SETTLE,
    );
    await userEvent.click(await canvas.findByRole("button", { name: m.common_actions_undo() }));
    await rowOf(canvasElement, "activity-pricing-call");
  };
</script>

<Story
  name="Needs you, a conversation open"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
/>

<Story
  name="Needs you, light"
  args={{ theme: "light" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
/>

<Story
  name="Needs you, a chat message not filed yet"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${CHAT_REPLY_ID}#chat-${CHAT_REPLY_MESSAGE_ID}`)}
  play={unfiledChatMessageOpensTheCircleChat}
/>

<Story
  name="Needs you, a chat message filed into a conversation"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${FILED_CHAT_REPLY_ID}#reply-${FILED_CHAT_REPLY_MESSAGE_ID}`)}
  play={filedChatMessageOpensItsConversation}
/>

<Story
  name="Promise, open with a due date"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_OPEN_ID}`)}
  play={openPromiseShowsWhatAndWhere}
/>

<Story
  name="Promise, overdue"
  args={{ state: "subjects", theme: "light" }}
  parameters={atUrl(`?item=${PROMISE_OVERDUE_ID}`)}
  play={overduePromiseSaysSo}
/>

<Story
  name="Promise, closed by you"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_DONE_ID}`)}
  play={closedPromiseHasNoActions}
/>

<Story
  name="Promise, closed by Reintersect"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_REINTERSECT_ID}`)}
  play={reintersectSaysWhy}
/>

<Story
  name="Promise, no link to where it was said"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_NO_LINK_ID}`)}
  play={unlinkedPromiseKeepsItsActions}
/>

<Story
  name="Promise, from a guessed voice"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_PROBABLE_ID}`)}
  play={guessedVoiceSaysProbably}
/>

<Story
  name="Promise, from a guessed voice, light"
  args={{ state: "subjects", theme: "light" }}
  parameters={atUrl(`?item=${PROMISE_PROBABLE_ID}`)}
/>

<Story
  name="Promise, loading"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_LOADING_ID}`)}
  play={loadingPromiseKeepsItsTitle}
/>

<Story
  name="Promise, mark done then undo"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_OPEN_ID}`)}
  play={markDoneClosesThePromise}
/>

<Story
  name="Promise someone else made"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?tab=worthKnowing&item=${PROMISE_THEIRS_ID}`)}
  play={theirPromiseStaysAPreview}
/>

<Story
  name="Phone, a promise"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${PROMISE_OPEN_ID}`)}
  globals={PHONE}
/>

<Story
  name="Move request"
  args={{ state: "subjects", theme: "dark" }}
  parameters={atUrl(`?item=${MOVE_REQUEST_ID}`)}
  play={moveRequestIsNamed}
/>

<Story name="Worth knowing" args={{ theme: "dark" }} parameters={atUrl("?tab=worthKnowing")} />

<Story
  name="Worth knowing, light"
  args={{ theme: "light" }}
  parameters={atUrl("?tab=worthKnowing")}
/>

<Story
  name="From a Home brief line"
  args={{ theme: "dark" }}
  parameters={atUrl("?subject=conversation%3Apost-sdk-release&from=home_brief")}
/>

<Story name="All done" args={{ state: "empty", theme: "dark" }} parameters={atUrl("")} />

<Story name="Loading" args={{ state: "loading", theme: "dark" }} parameters={atUrl("")} />

<Story name="Error" args={{ state: "error", theme: "light" }} parameters={atUrl("")} />

<Story name="Phone, the list" args={{ theme: "dark" }} parameters={atUrl("")} globals={PHONE} />

<Story
  name="Phone, opened from a link"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  globals={PHONE}
/>

<Story
  name="Phone, worth knowing"
  args={{ theme: "dark" }}
  parameters={atUrl("?tab=worthKnowing")}
  globals={PHONE}
/>

<Story
  name="Arrow keys switch tabs"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={arrowKeysSwitchTabs}
/>

<Story
  name="J moves to the next item"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={keyboardMoves}
/>

<Story name="Done, then undo" args={{ theme: "dark" }} parameters={atUrl("")} play={doneThenUndo} />

<Story
  name="Resizable list, dark"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  globals={DESKTOP}
  play={keyboardResizesTheList}
/>

<Story
  name="Resizable list, light, a saved width"
  args={{ theme: "light", listWidth: SAVED_LIST_WIDTH_PX }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  globals={DESKTOP}
  play={savedWidthComesBack}
/>

<Story
  name="Resizable list, tablet keeps the fixed width"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  globals={TABLET}
  play={tabletKeepsTheFixedList}
/>

<Story
  name="Resizable list, phone keeps the full-width list"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  globals={PHONE}
  play={phoneKeepsTheFullWidthList}
/>
