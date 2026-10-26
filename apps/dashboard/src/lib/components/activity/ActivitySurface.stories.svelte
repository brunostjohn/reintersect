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
    DM_DIRECT_ID,
    FILED_CHAT_REPLY_ID,
    FILED_CHAT_REPLY_MESSAGE_ID,
    FILED_CHAT_REPLY_TITLE,
    RATE_LIMITS_ID,
    STAGED_ARRIVAL,
    STORY_CIRCLE_NAME,
    UNAVAILABLE_ID,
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
  const AFTER_MENU = userEvent.setup({ pointerEventsCheck: 0 });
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

  const barKeepsResourcesBesideTheReason = async ({ canvasElement }: PlayContext) => {
    const scroll = await waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>("[data-circle-pane-scroll]");

      expect(element?.querySelector("[data-vrow-key]")).toBeTruthy();

      return element as HTMLElement;
    }, SETTLE);

    scroll.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: 40 }));
    scroll.scrollTop = scroll.scrollHeight;

    const bar = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-pane-header-bar]");

      expect(found?.querySelector("[data-pane-header-summary]")).toBeTruthy();

      return found as HTMLElement;
    }, SETTLE);
    const rectOf = (selector: string) =>
      bar.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    const reason = rectOf("[data-activity-reason]");
    const summary = rectOf("[data-pane-header-summary]");
    const open = [...bar.querySelectorAll<HTMLElement>("[data-activity-open]")]
      .map((element) => element.getBoundingClientRect())
      .find(({ width }) => width > 0);

    expect(summary && reason && Math.abs(summary.top - reason.top)).toBeLessThan(4);
    expect(summary && reason && summary.left - reason.right).toBeLessThan(16);
    expect(summary && open && summary.right).toBeLessThan(open?.left ?? 0);
  };

  const keyboardMoves = async ({ canvasElement }: PlayContext) => {
    const first = await rowOf(canvasElement, "activity-pricing-call");

    first.focus();
    await userEvent.keyboard("j");
    await waitFor(
      () => expect(document.activeElement?.getAttribute("data-activity-row")).toBe(RATE_LIMITS_ID),
      SETTLE,
    );
  };

  const unreadFilterHidesReadRows = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, "activity-agent-failed");
    await userEvent.click(
      await canvas.findByRole("button", { name: m.activity_show_unread_only() }),
    );
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector('[data-activity-row="activity-agent-failed"]'),
        ).toBeNull(),
      SETTLE,
    );
    expect(
      canvas.getByRole("button", { name: m.activity_show_all() }).getAttribute("aria-pressed"),
    ).toBe("true");
    await rowOf(canvasElement, RATE_LIMITS_ID);
  };

  const readStateIsWeightAndTone = async ({ canvasElement }: PlayContext) => {
    const unread = await rowOf(canvasElement, RATE_LIMITS_ID);
    const read = await rowOf(canvasElement, "activity-agent-failed");
    const titleOf = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-row-title]");

    expect(titleOf(unread)?.hasAttribute("data-unread")).toBe(true);
    expect(titleOf(read)?.hasAttribute("data-unread")).toBe(false);
    expect(Number(getComputedStyle(titleOf(unread) as HTMLElement).fontWeight)).toBeGreaterThan(
      Number(getComputedStyle(titleOf(read) as HTMLElement).fontWeight),
    );
    expect(read.querySelector("[data-row-needs-you]")).not.toBeNull();
  };

  const needsYouNamesTheAsk = async ({ canvasElement }: PlayContext) => {
    const needsYouOf = async (id: string) =>
      (await rowOf(canvasElement, id)).querySelector<HTMLElement>("[data-row-needs-you]");
    const reply = await needsYouOf(RATE_LIMITS_ID);

    expect(reply?.getAttribute("aria-label")).toBe(m.activity_needs_your_reply());
    expect((await needsYouOf(CHAT_REPLY_ID))?.getAttribute("aria-label")).toBe(
      m.activity_requests_need_you({ count: 2 }),
    );
    expect((await needsYouOf("activity-pricing-call"))?.getAttribute("aria-label")).toBe(
      m.activity_needs_you(),
    );
    expect(await needsYouOf("activity-decided")).toBeNull();
    await userEvent.hover(reply as HTMLElement);
    await waitFor(
      () =>
        expect(document.querySelector("[data-tooltip-content]")?.textContent).toContain(
          m.activity_needs_your_reply(),
        ),
      SETTLE,
    );
  };

  const rowsSayWhenAndWhere = async ({ canvasElement }: PlayContext) => {
    const dm = await rowOf(canvasElement, DM_DIRECT_ID);
    const needsYou = await rowOf(canvasElement, RATE_LIMITS_ID);
    const circleTitled = await rowOf(canvasElement, CHAT_REPLY_ID);
    const where = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-row-where]");

    expect(dm.querySelector("[data-row-icon] img")).toBeNull();
    expect(dm.querySelector("[data-row-face]")).not.toBeNull();
    expect(where(dm)?.textContent?.trim()).toBe("");
    expect(needsYou.querySelector("[data-row-when] [data-row-needs-you]")).not.toBeNull();
    expect(where(needsYou)?.textContent).toContain(STORY_CIRCLE_NAME);
    expect(needsYou.querySelector("[data-row-reason]")?.textContent).not.toContain("·");
    expect(where(circleTitled)?.textContent?.trim()).toBe("");
  };

  const narrowRowsShowTheCircleEmoji = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, RATE_LIMITS_ID);
    const name = row.querySelector<HTMLElement>("[data-row-where] .truncate");

    expect(row.querySelector("[data-row-where]")?.textContent).toContain(STORY_CIRCLE_NAME);
    await waitFor(
      () => expect(getComputedStyle(name as HTMLElement).position).toBe("absolute"),
      SETTLE,
    );
  };

  const summaryClampsToTwoLines = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, RATE_LIMITS_ID);
    const summary = row.querySelector<HTMLElement>("[data-row-summary]");

    expect(summary).not.toBeNull();
    expect(summary?.classList.contains("line-clamp-2")).toBe(true);
    expect(row.querySelector('[data-row-status="waiting"]')).not.toBeNull();
  };

  const unavailableKeepsItsSummary = async ({ canvasElement }: PlayContext) => {
    const row = await rowOf(canvasElement, UNAVAILABLE_ID);

    expect(row.querySelector("[data-row-summary]")).not.toBeNull();
    await waitFor(
      () => expect(canvasElement.querySelector("[data-activity-unavailable]")).not.toBeNull(),
      SETTLE,
    );
  };

  const markUnreadKeepsTheSelection = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, "activity-pricing-call");

    await waitFor(
      () => expect(row.querySelector("[data-row-title]")?.hasAttribute("data-unread")).toBe(false),
      SETTLE,
    );
    const [markUnread] = canvas.getAllByRole("button", { name: m.activity_mark_unread() });

    if (markUnread) await userEvent.click(markUnread);
    await waitFor(
      () => expect(row.querySelector("[data-row-title]")?.hasAttribute("data-unread")).toBe(true),
      SETTLE,
    );
    expect(row.getAttribute("aria-current")).toBe("true");
  };

  const rowOrder = (canvasElement: HTMLElement) =>
    [...canvasElement.querySelectorAll<HTMLElement>("[data-activity-row]")]
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map((row) => row.getAttribute("data-activity-row"));

  const stagedArrivalWaitsForNewActivity = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const arrived = STAGED_ARRIVAL.id;
    const list = await waitFor(() => {
      const scroller = canvasElement.querySelector<HTMLElement>("[data-activity-list]");

      expect(scroller).not.toBeNull();

      return scroller as HTMLElement;
    }, SETTLE);

    await rowOf(canvasElement, arrived);
    list.scrollTo({ top: list.scrollHeight });
    list.dispatchEvent(new Event("scroll"));

    const pill = await canvas.findByRole(
      "button",
      { name: m.common_labels_new_activity() },
      { timeout: 12_000 },
    );
    const staged = rowOrder(canvasElement);

    expect(staged.at(0)).not.toBe(arrived);
    expect(staged).toContain(arrived);
    await userEvent.click(pill);
    await waitFor(() => expect(rowOrder(canvasElement).at(0)).toBe(arrived), SETTLE);
    await waitFor(() => expect(list.scrollTop).toBe(0), SETTLE);
  };

  const arrivalAtTheTopMovesAtOnce = async ({ canvasElement }: PlayContext) => {
    const list = await waitFor(() => {
      const scroller = canvasElement.querySelector<HTMLElement>("[data-activity-list]");

      expect(scroller).not.toBeNull();

      return scroller as HTMLElement;
    }, SETTLE);

    await waitFor(() => expect(rowOrder(canvasElement).at(0)).toBe(STAGED_ARRIVAL.id), SETTLE);
    expect(list.scrollTop).toBe(0);
    expect(canvasElement.querySelector("[data-activity-new]")).toBeNull();
  };

  const runBulk = async (canvasElement: HTMLElement, item: string) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await rowOf(canvasElement, "activity-agent-failed");
    await userEvent.click(await canvas.findByRole("button", { name: m.activity_more_actions() }));
    await userEvent.click(await body.findByText(item, {}, SETTLE));
  };

  const deleteAllReadThenUndo = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, "activity-decided");
    await runBulk(canvasElement, m.activity_delete_all_read());
    await waitFor(
      () =>
        expect(canvasElement.querySelector('[data-activity-row="activity-decided"]')).toBeNull(),
      SETTLE,
    );
    await rowOf(canvasElement, "activity-agent-failed");
    await canvas.findByText(m.activity_deleted_all_read(), { exact: false }, SETTLE);
    await AFTER_MENU.click(await canvas.findByRole("button", { name: m.common_actions_undo() }));
    await rowOf(canvasElement, "activity-decided");
  };

  const markAllReadThenUndo = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const unreadTitle = () =>
      canvasElement
        .querySelector('[data-activity-row="activity-rate-limits"] [data-row-title]')
        ?.hasAttribute("data-unread");

    await runBulk(canvasElement, m.activity_mark_all_read());
    await waitFor(() => expect(unreadTitle()).toBe(false), SETTLE);
    await AFTER_MENU.click(await canvas.findByRole("button", { name: m.common_actions_undo() }));
    await waitFor(() => expect(unreadTitle()).toBe(true), SETTLE);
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
    expect(row.querySelector("[data-row-where]")?.textContent).toContain(STORY_CIRCLE_NAME);

    const host = await liveHostOf(canvasElement, "conversation");

    expect(host.querySelector("[data-circle-pane]")).not.toBeNull();
  };

  const promisePaneOf = (canvasElement: HTMLElement, status: string) =>
    waitFor(() => {
      const pane = canvasElement.querySelector<HTMLElement>(
        `[data-activity-live="promise"][data-activity-cta="${status === "loading" ? "loading" : "ready"}"]`,
      );

      expect(pane).not.toBeNull();

      return pane as HTMLElement;
    }, SETTLE);

  const openPromiseShowsWhatAndWhere = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");

    expect(pane.querySelector('[data-promise-due="due"]')).not.toBeNull();
    expect(pane.querySelector('[data-promise-people="to"]')).not.toBeNull();
    await waitFor(
      () =>
        expect(pane.querySelector("[data-activity-open]")?.getAttribute("href")).toBe(
          PROMISE_OPEN_HREF,
        ),
      SETTLE,
    );
    expect(pane.querySelectorAll("[data-promise-actions] button")).toHaveLength(2);
  };

  const overduePromiseSaysSo = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");

    expect(pane.querySelector('[data-promise-due="overdue"]')).not.toBeNull();
    expect(pane.querySelector("[data-cta-source]")).not.toBeNull();
  };

  const closedPromiseHasNoActions = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "done");

    await waitFor(() => expect(pane.querySelector("[data-cta-handled]")).not.toBeNull(), SETTLE);
    expect(pane.querySelector("[data-promise-actions]")).toBeNull();
  };

  const reintersectSaysWhy = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "dropped");

    await waitFor(
      () =>
        expect(
          pane.querySelector('[data-promise-closed="reintersect"] [data-promise-why-reason]'),
        ).not.toBeNull(),
      SETTLE,
    );
  };

  const unlinkedPromiseKeepsItsActions = async ({ canvasElement }: PlayContext) => {
    const pane = await promisePaneOf(canvasElement, "open");

    await waitFor(
      () => expect(pane.querySelector("[data-promise-actions]")).not.toBeNull(),
      SETTLE,
    );
    expect(pane.querySelector("[data-cta-source-open]")).toBeNull();
    expect(pane.querySelector("[data-cta-source] a")).toBeNull();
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
    await canvas.findByRole("button", { name: m.common_actions_undo() }, SETTLE);
    await rowOf(canvasElement, PROMISE_OPEN_ID);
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

  const deleteThenUndo = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await rowOf(canvasElement, "activity-pricing-call");

    const [remove] = await waitFor(
      () => canvas.getAllByRole("button", { name: m.activity_delete() }),
      SETTLE,
    );

    if (remove) await userEvent.click(remove);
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
  name="A conversation open"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
/>

<Story
  name="A conversation open, collapsed header with a resource"
  args={{ theme: "dark", resources: 1 }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  globals={DESKTOP}
  play={barKeepsResourcesBesideTheReason}
/>

<Story
  name="Phone, a conversation open, collapsed header with resources"
  args={{ theme: "light", resources: 3 }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  globals={PHONE}
  play={barKeepsResourcesBesideTheReason}
/>

<Story
  name="A conversation open, light"
  args={{ theme: "light" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
/>

<Story
  name="A chat message not filed yet"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${CHAT_REPLY_ID}#chat-${CHAT_REPLY_MESSAGE_ID}`)}
  play={unfiledChatMessageOpensTheCircleChat}
/>

<Story
  name="A chat message filed into a conversation"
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
  parameters={atUrl(`?item=${PROMISE_THEIRS_ID}`)}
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

<Story
  name="Populated, read and unread"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={readStateIsWeightAndTone}
/>

<Story
  name="Populated, light"
  args={{ theme: "light" }}
  parameters={atUrl("")}
  play={readStateIsWeightAndTone}
/>

<Story
  name="Long summary and a pending request"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${RATE_LIMITS_ID}`)}
  play={summaryClampsToTwoLines}
/>

<Story
  name="Rows: when and where"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  globals={DESKTOP}
  play={rowsSayWhenAndWhere}
/>

<Story
  name="Rows at the narrowest list"
  args={{ theme: "light", listWidth: ACTIVITY_LIST_WIDTH_MIN_PX }}
  parameters={atUrl(`?item=${CHAT_REPLY_ID}`)}
  globals={DESKTOP}
  play={narrowRowsShowTheCircleEmoji}
/>

<Story
  name="Needs you: one request, several, none"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  globals={DESKTOP}
  play={needsYouNamesTheAsk}
/>

<Story
  name="Unavailable source"
  args={{ theme: "dark" }}
  parameters={atUrl(`?item=${UNAVAILABLE_ID}`)}
  play={unavailableKeepsItsSummary}
/>

<Story
  name="Unread filter"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={unreadFilterHidesReadRows}
/>

<Story
  name="Unread filter, nothing unread"
  args={{ state: "empty", theme: "dark" }}
  parameters={atUrl("?filter=unread")}
/>

<Story
  name="From a Home brief line"
  args={{ theme: "dark" }}
  parameters={atUrl("?subject=conversation%3Apost-sdk-release&from=home_brief")}
/>

<Story name="Empty" args={{ state: "empty", theme: "dark" }} parameters={atUrl("")} />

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
  name="Phone, unread filter"
  args={{ theme: "dark" }}
  parameters={atUrl("?filter=unread")}
  globals={PHONE}
/>

<Story
  name="Staged arrival while scrolled down"
  args={{ theme: "dark", arrivalAfterMs: 6000 }}
  parameters={atUrl("")}
  play={stagedArrivalWaitsForNewActivity}
  globals={DESKTOP}
/>

<Story
  name="Arrival at the top moves at once"
  args={{ theme: "dark", arrivalAfterMs: 1500 }}
  parameters={atUrl("")}
  play={arrivalAtTheTopMovesAtOnce}
  globals={DESKTOP}
/>

<Story
  name="Delete all read, then undo"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={deleteAllReadThenUndo}
  globals={DESKTOP}
/>

<Story
  name="Mark all read, then undo"
  args={{ theme: "light" }}
  parameters={atUrl("")}
  play={markAllReadThenUndo}
  globals={DESKTOP}
/>

<Story
  name="Mark unread keeps the selection"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={markUnreadKeepsTheSelection}
/>

<Story
  name="J moves to the next item"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={keyboardMoves}
/>

<Story
  name="Delete, then undo"
  args={{ theme: "dark" }}
  parameters={atUrl("")}
  play={deleteThenUndo}
/>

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
