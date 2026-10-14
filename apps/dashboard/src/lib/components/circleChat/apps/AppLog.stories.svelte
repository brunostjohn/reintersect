<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { storyPage } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import AppLogPlayground from "./AppLogPlayground.svelte";
  import { APP_LOG_STORY_STREAMS } from "./appLogStoryEvents";
  import {
    APP_LOG_STORY_BURST_POST,
    APP_LOG_STORY_MOVED_POST,
    APP_LOG_STORY_OPEN_POST,
    APP_LOG_STORY_RELEASE_POST,
    appLogPostId,
  } from "./appLogStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/App streams log",
    component: AppLogPlayground,
    parameters: { layout: "fullscreen", ...storyPage("apps") },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const PHONE_HOVER_SETTLE_MS = 400;

  const FOCUSED_POST = appLogPostId("pr-1842");

  const NEWEST_POST = appLogPostId("deploy-483");

  const CI_POST = appLogPostId("ci-main");

  const GITHUB_POSTS = [
    appLogPostId("pr-1842"),
    APP_LOG_STORY_RELEASE_POST,
    APP_LOG_STORY_BURST_POST,
    CI_POST,
  ];

  const LIST_SKELETON_WAIT_MS = 400;

  const SEQUENCE_STEP_MS = 1500;

  const appsPage = (search: string) => {
    const { page } = storyPage("apps").sveltekit_experimental.state;
    const url = new URL(page.url);

    url.search = search;

    return { sveltekit_experimental: { state: { page: { ...page, url } } } };
  };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const allRows = (canvasElement: HTMLElement) =>
    Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-app-log-row]"));

  const rowsOf = (canvasElement: HTMLElement, postId: string) =>
    Array.from(canvasElement.querySelectorAll<HTMLElement>(`[data-app-log-thread="${postId}"]`));

  const otherRows = (canvasElement: HTMLElement, postId: string) =>
    allRows(canvasElement).filter((row) => row.dataset.appLogThread !== postId);

  const firstRowOf = async (canvasElement: HTMLElement, postId: string) => {
    const [row] = await waitFor(() => {
      const rows = rowsOf(canvasElement, postId);

      expect(rows.length).toBeGreaterThan(0);

      return rows;
    });

    if (!row) throw new Error(`Expected a row for ${postId}`);

    return row;
  };

  const listsNewestFirst = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(allRows(canvasElement)[0]?.dataset.appLogThread).toBe(NEWEST_POST));

    const times = Array.from(
      canvasElement.querySelectorAll<HTMLTimeElement>("[data-app-log-row] time[datetime]"),
    ).map((time) => Date.parse(time.dateTime));

    await expect(times).toStrictEqual([...times].sort((first, second) => second - first));
  };

  const showsNewAbove = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-app-log-new-above]")).not.toBeNull(),
    );
  };

  const focusesFromTheChip = async ({ canvasElement }: PlayContext) => {
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);
    const chip = row.querySelector<HTMLButtonElement>("[data-switch-tag]");

    if (!chip) throw new Error("Expected a thread chip on the row");

    await userEvent.click(chip);

    await waitFor(() => expect(chip.getAttribute("aria-pressed")).toBe("true"));
    await waitFor(() =>
      expect(
        otherRows(canvasElement, APP_LOG_STORY_OPEN_POST).every(
          (other) => other.dataset.chatEmphasis === "focusDimmed",
        ),
      ).toBe(true),
    );
  };

  const keepsTheFocus = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => {
      const chips = rowsOf(canvasElement, FOCUSED_POST).flatMap((row) =>
        Array.from(row.querySelectorAll("[data-switch-tag]")),
      );

      expect(chips.length).toBeGreaterThan(0);
      expect(chips.every((chip) => chip.getAttribute("aria-pressed") === "true")).toBe(true);
    });
  };

  const movesOnce = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);
    const more = row.querySelector<HTMLButtonElement>("[data-app-log-row-menu]");

    if (!more) throw new Error("Expected the row's menu button");

    await userEvent.click(more);
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.circles_apps_log_move(),
      }),
    );

    await waitFor(() =>
      expect(canvas.getByTestId("app-log-story-moves").textContent).toBe(APP_LOG_STORY_OPEN_POST),
    );
    await waitFor(() =>
      expect(
        rowsOf(canvasElement, APP_LOG_STORY_OPEN_POST).every(
          (moved) => moved.dataset.appLogMoved === "",
        ),
      ).toBe(true),
    );
    await expect(canvas.getByTestId("app-log-story-opened").textContent).toBe("");
  };

  const linksTheMovedThread = async ({ canvasElement }: PlayContext) => {
    const links = await waitFor(() => {
      const found = rowsOf(canvasElement, APP_LOG_STORY_MOVED_POST).map((row) =>
        row.querySelector<HTMLAnchorElement>("a[data-app-log-text]"),
      );

      expect(found.length).toBeGreaterThan(0);

      return found;
    });

    for (const link of links) {
      await expect(link?.getAttribute("href")).toContain(`c=${APP_LOG_STORY_MOVED_POST}`);
    }
  };

  const groupsRuns = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(allRows(canvasElement).length).toBeGreaterThan(4));

    const rows = allRows(canvasElement);
    const continuing = rows.filter((row) => row.dataset.appLogRunStart === undefined);
    const withoutTopic = rows.filter((row) => row.querySelector("[data-app-log-topic]") === null);

    await expect(continuing.length).toBeGreaterThan(0);
    await expect(withoutTopic.length).toBeGreaterThan(0);
    await expect(continuing.every((row) => row.querySelector("[data-app-log-app]") === null)).toBe(
      true,
    );
  };

  const elementIn = <Found extends Element>(parent: ParentNode, selector: string) => {
    const found = parent.querySelector<Found>(selector);

    if (!found) throw new Error(`Expected ${selector}`);

    return found;
  };

  const leftOf = (parent: ParentNode, selector: string) =>
    Math.round(elementIn<HTMLElement>(parent, selector).getBoundingClientRect().left);

  const TEXT_SELECTOR = "[data-app-log-text] > span:last-child";

  const showsEveryIcon = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowsOf(canvasElement, CI_POST)).toHaveLength(2));

    const rows = allRows(canvasElement);
    const continuing = rows.filter((row) => row.dataset.appLogRunStart === undefined);
    const [ciTopic] = rowsOf(canvasElement, CI_POST);

    await expect(rows.every((row) => row.querySelector("[data-app-log-icon]") !== null)).toBe(true);
    await expect(
      rows
        .filter((row) => row.dataset.appLogRunStart === "")
        .every((row) => row.querySelector("[data-app-log-app]") !== null),
    ).toBe(true);
    await expect(continuing.length).toBeGreaterThan(2);
    await expect(
      continuing.every(
        (row) =>
          row.querySelector("[data-app-log-app]") === null &&
          elementIn(row, "[data-app-log-icon]").getAttribute("aria-hidden") === "true",
      ),
    ).toBe(true);
    await expect(ciTopic?.dataset.appLogRunStart).toBeUndefined();
    await expect(new Set(rows.map((row) => leftOf(row, TEXT_SELECTOR))).size).toBe(1);
    await expect(new Set(rows.map((row) => leftOf(row, "[data-app-log-icon]"))).size).toBe(1);
  };

  const topicRows = async (canvasElement: HTMLElement) => {
    const conversation = await firstRowOf(canvasElement, APP_LOG_STORY_MOVED_POST);
    const [topic, sameTopic] = await waitFor(() => {
      const found = rowsOf(canvasElement, CI_POST);

      expect(found).toHaveLength(2);

      return found;
    });

    if (!(topic && sameTopic)) throw new Error("Expected both CI on main events");

    return { conversation, topic, sameTopic };
  };

  const distinguishesTopics = async ({ canvasElement }: PlayContext) => {
    const { conversation, topic, sameTopic } = await topicRows(canvasElement);
    const open = elementIn<HTMLAnchorElement>(
      conversation,
      '[data-app-log-topic="conversation"] a[data-app-log-open]',
    );

    await expect(open.getAttribute("href")).toContain(`c=${APP_LOG_STORY_MOVED_POST}`);
    await expect(conversation.querySelector("[data-app-log-topic] [data-phase]")).toBeNull();
    await expect(
      topic.querySelector('[data-app-log-topic="topic"] [data-switch-tag]'),
    ).not.toBeNull();
    await expect(topic.querySelector("a[data-app-log-open]")).toBeNull();
    await expect(sameTopic.querySelector("[data-app-log-topic]")).toBeNull();
    await expect(getComputedStyle(elementIn(sameTopic, "[data-app-log-rail]")).display).toBe(
      "block",
    );
    await expect(leftOf(conversation, "[data-app-log-topic]")).toBe(
      leftOf(topic, "[data-app-log-topic]"),
    );
  };

  const distinguishesTopicsNarrow = async ({ canvasElement }: PlayContext) => {
    const { conversation, topic, sameTopic } = await topicRows(canvasElement);

    await expect(
      elementIn(conversation, "[data-app-log-meta]").querySelector("a[data-app-log-open]"),
    ).not.toBeNull();
    await expect(
      elementIn(topic, "[data-app-log-meta]").querySelector("[data-switch-tag]"),
    ).not.toBeNull();
    await expect(getComputedStyle(elementIn(sameTopic, "[data-app-log-rail]")).display).toBe(
      "none",
    );
    await expect(leftOf(conversation, "[data-app-log-meta] .app-log-time")).toBe(
      leftOf(conversation, TEXT_SELECTOR),
    );
  };

  const showsOneSkeleton = async ({ canvasElement }: PlayContext) => {
    await new Promise((settled) => setTimeout(settled, LIST_SKELETON_WAIT_MS));

    const screen = canvasElement.querySelector<HTMLElement>("[data-app-log-screen]");

    await expect(canvasElement.querySelectorAll("[data-app-log-skeleton]")).toHaveLength(1);
    await expect(canvasElement.querySelectorAll("[data-app-log-toolbar-skeleton]")).toHaveLength(1);
    await expect(screen === null || getComputedStyle(screen).visibility === "hidden").toBe(true);
  };

  const swapsOnce = async ({ canvasElement }: PlayContext) => {
    const counts = [canvasElement.querySelectorAll("[data-app-log-skeleton]").length];
    const observer = new MutationObserver(() =>
      counts.push(canvasElement.querySelectorAll("[data-app-log-skeleton]").length),
    );
    const skeletonLine = elementIn<HTMLElement>(
      canvasElement,
      "[data-app-log-skeleton] [data-app-log-grid]",
    );
    const skeletonToolbar = elementIn<HTMLElement>(
      canvasElement,
      "[data-app-log-toolbar-skeleton]",
    );
    const before = {
      line: skeletonLine.getBoundingClientRect(),
      toolbar: skeletonToolbar.getBoundingClientRect().height,
    };

    observer.observe(canvasElement, { childList: true, subtree: true });
    await waitFor(() => expect(allRows(canvasElement).length).toBeGreaterThan(0), {
      timeout: SEQUENCE_STEP_MS * 4,
    });
    observer.disconnect();

    const line = elementIn<HTMLElement>(
      canvasElement,
      "[data-app-log-line]",
    ).getBoundingClientRect();

    await expect(Math.max(...counts)).toBe(1);
    await expect(canvasElement.querySelector("[data-app-log-skeleton]")).toBeNull();
    await expect(
      elementIn<HTMLElement>(canvasElement, "[data-app-log-toolbar]").getBoundingClientRect()
        .height,
    ).toBe(before.toolbar);
    await expect(Math.round(line.top)).toBe(Math.round(before.line.top));
    await expect(Math.round(line.left)).toBe(Math.round(before.line.left));
  };

  const pillOf = (row: HTMLElement) =>
    waitFor(() => elementIn<HTMLElement>(row, "[data-app-log-pill]"), { timeout: 5000 });

  const lineHeightOf = (row: HTMLElement) =>
    elementIn<HTMLElement>(row, "[data-app-log-line]").getBoundingClientRect().height;

  const showsTheHoverPill = async ({ canvasElement }: PlayContext) => {
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);
    const text = elementIn<HTMLElement>(row, TEXT_SELECTOR);

    await userEvent.hover(row);

    const pill = await pillOf(row);

    await expect(text.getBoundingClientRect().right).toBeLessThanOrEqual(
      pill.getBoundingClientRect().left,
    );
  };

  const keepsRowGeometry = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);
    const resting = lineHeightOf(row);

    await userEvent.hover(row);
    await pillOf(row);
    await expect(lineHeightOf(row)).toBe(resting);

    await userEvent.click(elementIn<HTMLButtonElement>(row, "[data-app-log-row-menu]"));
    await body.findByRole("menuitem", { name: m.circles_apps_log_move() });
    await expect(lineHeightOf(row)).toBe(resting);
    await userEvent.keyboard("{Escape}");

    await userEvent.hover(row);

    const react = within(await pillOf(row)).getByRole("button", {
      name: m.common_actions_add_reaction(),
    });

    await userEvent.click(react);
    await waitFor(() => expect(react).toHaveAttribute("aria-expanded", "true"));
    await expect(lineHeightOf(row)).toBe(resting);
    await userEvent.keyboard("{Escape}");
  };

  const keepsPhoneRowGeometry = async ({ canvasElement }: PlayContext) => {
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);
    const resting = lineHeightOf(row);

    await userEvent.hover(row);
    await new Promise((settled) => setTimeout(settled, PHONE_HOVER_SETTLE_MS));
    await expect(row.querySelector("[data-app-log-pill]")).toBeNull();
    await expect(lineHeightOf(row)).toBe(resting);
  };

  const showsTheMinuteOnce = async ({ canvasElement }: PlayContext) => {
    const rows = await waitFor(() => {
      const found = rowsOf(canvasElement, APP_LOG_STORY_BURST_POST);

      expect(found).toHaveLength(3);

      return found;
    });

    const marked = (selector: string) => rows.map((row) => row.querySelector(selector) !== null);

    await expect(marked("[data-app-log-time-repeat]")).toStrictEqual([false, true, true]);
    await expect(marked("[data-app-log-app]")).toStrictEqual([true, false, false]);
  };

  const readsAtRowScale = async ({ canvasElement }: PlayContext) => {
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_RELEASE_POST);

    await userEvent.click(toggleOf(row));

    const heading = await waitFor(() => elementIn<HTMLElement>(row, "[data-app-log-body] h1"));
    const item = elementIn<HTMLElement>(row, "[data-app-log-body] li");

    await expect(getComputedStyle(heading).fontSize).toBe(getComputedStyle(item).fontSize);
  };

  const offersRetry = async ({ canvasElement }: PlayContext) => {
    const retry = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLButtonElement>("[data-app-log-retry]");

      if (!found) throw new Error("Expected a Try again button");

      return found;
    });

    await expect(retry).toHaveAccessibleName(m.common_actions_try_again());
    await userEvent.click(retry);
  };

  const opensFromTheRow = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_MOVED_POST);
    const text = row.querySelector<HTMLAnchorElement>("[data-app-log-text]");

    if (!text) throw new Error("Expected the row's text to open its conversation");

    await expect(text.getAttribute("href")).toContain(`c=${APP_LOG_STORY_MOVED_POST}`);
    await userEvent.click(text);
    await waitFor(() =>
      expect(canvas.getByTestId("app-log-story-opened").textContent).toBe(APP_LOG_STORY_MOVED_POST),
    );

    text.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(canvas.getByTestId("app-log-story-opened").textContent).toBe(
        `${APP_LOG_STORY_MOVED_POST},${APP_LOG_STORY_MOVED_POST}`,
      ),
    );
  };

  const toggleOf = (row: HTMLElement) => {
    const toggle = row.querySelector<HTMLButtonElement>("[data-app-log-toggle]");

    if (!toggle) throw new Error("Expected a row without a conversation to toggle in place");

    return toggle;
  };

  const togglesWithoutAConversation = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const row = await firstRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);
    const toggle = toggleOf(row);

    await expect(row.querySelector("a[data-app-log-text]")).toBeNull();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "true"));
    await expect(row.dataset.appLogExpanded).toBe("");

    toggle.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "false"));

    await userEvent.keyboard(" ");
    await waitFor(() => expect(toggle).toHaveAttribute("aria-expanded", "true"));
    await expect(canvas.getByTestId("app-log-story-opened").textContent).toBe("");
  };

  const expandableRowOf = (canvasElement: HTMLElement, postId: string) =>
    waitFor(() => {
      const found = rowsOf(canvasElement, postId).find(
        (row) => row.querySelector("[data-app-log-expand]") !== null,
      );

      if (!found) throw new Error(`Expected an expandable event for ${postId}`);

      return found;
    });

  const expandsTheEvent = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const row = await expandableRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);

    await userEvent.click(toggleOf(row));
    await waitFor(() => expect(row.querySelector("[data-app-log-body]")).not.toBeNull());
    await expect(canvas.getByTestId("app-log-story-opened").textContent).toBe("");
  };

  const staysCollapsed = async ({ canvasElement }: PlayContext) => {
    const row = await expandableRowOf(canvasElement, APP_LOG_STORY_OPEN_POST);

    await expect(toggleOf(row)).toHaveAttribute("aria-expanded", "false");
    await expect(row.querySelector("[data-app-log-body]")).toBeNull();
  };

  const offersAdd = async ({ canvasElement }: PlayContext) => {
    const add = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        "[data-app-log-toolbar] [data-app-log-add]",
      );

      if (!found) throw new Error("Expected the add button");

      return found;
    });

    await expect(add).toHaveAccessibleName(m.circles_apps_empty_add());
  };

  const explainsAdd = async ({ canvasElement }: PlayContext) => {
    const add = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-app-log-add]");

      if (!found) throw new Error("Expected the add button");

      return found;
    });

    await userEvent.hover(add);
    await waitFor(
      () =>
        expect(
          canvasElement.ownerDocument.body.querySelector("[data-tooltip-content]"),
        ).toHaveTextContent(m.circles_apps_empty_add()),
      { timeout: 3000 },
    );
  };

  const hidesAdd = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-app-log-toolbar]")).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-app-log-add]")).toBeNull();
  };

  const keepsOneApp = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(allRows(canvasElement).length).toBeGreaterThan(0));
    await expect(
      allRows(canvasElement).every((row) => GITHUB_POSTS.includes(row.dataset.appLogThread ?? "")),
    ).toBe(true);
    await expect(
      canvasElement
        .querySelector("[data-app-log-stream-filter]")
        ?.getAttribute("data-app-log-stream-filter"),
    ).toBe("1");
    await expect(allRows(canvasElement)[0]?.querySelector("[data-app-log-app]")).toHaveTextContent(
      "GitHub",
    );
  };

  const offersClearFilters = async ({ canvasElement }: PlayContext) => {
    const empty = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>('[data-app-log-empty="filtered"]');

      expect(found).not.toBeNull();

      return found;
    });

    await expect(
      within(empty as HTMLElement).getByRole("button", {
        name: m.circles_apps_log_clear_filters(),
      }),
    ).toBeVisible();
    await expect(empty).toHaveTextContent(
      m.circles_apps_log_empty_query({ query: "nothing like this" }),
    );
  };

  const listsEveryApp = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-app-log-stream-filter]");

      expect(found).not.toBeNull();

      return found as HTMLElement;
    });

    await userEvent.click(trigger);

    const body = within(canvasElement.ownerDocument.body);

    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.querySelectorAll("[data-app-log-stream-option]").length,
      ).toBe(APP_LOG_STORY_STREAMS.length),
    );
    await expect(
      body.getByRole("menuitemcheckbox", {
        name: m.circles_apps_filter_stream_subscribed({ name: "GitHub" }),
      }),
    ).toHaveAttribute("aria-checked", "true");
  };

  const bellState = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLButtonElement>("[data-app-log-subscribe-all]");

  const subscribesTheRest = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(bellState(canvasElement)?.getAttribute("aria-pressed")).toBe("mixed"),
    );

    const bell = bellState(canvasElement);

    if (!bell) throw new Error("Expected the subscribe-all bell");

    await userEvent.click(bell);
    await waitFor(() => expect(bell.getAttribute("aria-pressed")).toBe("true"));
  };

  const showsSubscribed =
    (pressed: "true" | "false") =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(() =>
        expect(bellState(canvasElement)?.getAttribute("aria-pressed")).toBe(pressed),
      );
    };

  const slidesInAtTheTop = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(allRows(canvasElement)[0]?.dataset.appLogThread).toBe(NEWEST_POST));
    await userEvent.click(canvas.getByTestId("app-log-story-append"));
    await userEvent.click(canvas.getByTestId("app-log-story-append"));

    await waitFor(() =>
      expect(allRows(canvasElement)[0]?.dataset.appLogThread).toBe(appLogPostId("pr-1851")),
    );
    await expect(
      canvasElement.querySelectorAll("[data-app-log-arrived]").length,
    ).toBeGreaterThanOrEqual(2);
  };
</script>

<Story name="Events, dark" args={{ theme: "dark" }} play={linksTheMovedThread} />

<Story name="Events, light" args={{ theme: "light" }} play={listsNewestFirst} />

<Story
  name="New since your last visit, dark"
  args={{ theme: "dark", state: "unseen" }}
  play={showsNewAbove}
/>

<Story name="Row opens its conversation, light" args={{ theme: "light" }} play={opensFromTheRow} />

<Story
  name="Row without a conversation expands in place, light"
  args={{ theme: "light" }}
  play={togglesWithoutAConversation}
/>

<Story name="No conversation, collapsed, dark" args={{ theme: "dark" }} play={staysCollapsed} />

<Story name="No conversation, expanded, dark" args={{ theme: "dark" }} play={expandsTheEvent} />

<Story name="No conversation, expanded, light" args={{ theme: "light" }} play={expandsTheEvent} />

<Story
  name="No conversation, expanded, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={expandsTheEvent}
/>

<Story name="Chip focuses a thread, light" args={{ theme: "light" }} play={focusesFromTheChip} />

<Story
  name="One thread in focus, dark"
  args={{ theme: "dark", initialFocus: FOCUSED_POST }}
  play={keepsTheFocus}
/>

<Story name="Move a thread to the chat, dark" args={{ theme: "dark" }} play={movesOnce} />

<Story name="Runs and topic changes, dark" args={{ theme: "dark" }} play={groupsRuns} />

<Story name="Runs and topic changes, light" args={{ theme: "light" }} play={groupsRuns} />

<Story
  name="Runs and topic changes, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={groupsRuns}
/>

<Story name="Every row shows its app, dark" args={{ theme: "dark" }} play={showsEveryIcon} />

<Story name="Every row shows its app, light" args={{ theme: "light" }} play={showsEveryIcon} />

<Story
  name="Every row shows its app, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={showsEveryIcon}
/>

<Story
  name="Conversation, topic and same topic, dark"
  args={{ theme: "dark" }}
  play={distinguishesTopics}
/>

<Story
  name="Conversation, topic and same topic, light"
  args={{ theme: "light" }}
  play={distinguishesTopics}
/>

<Story
  name="Conversation, topic and same topic, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={distinguishesTopicsNarrow}
/>

<Story name="Hover pill, dark" args={{ theme: "dark" }} play={showsTheHoverPill} />

<Story name="Hover pill, light" args={{ theme: "light" }} play={showsTheHoverPill} />

<Story name="Hover keeps the row height, dark" args={{ theme: "dark" }} play={keepsRowGeometry} />

<Story
  name="Hover keeps the row height, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={keepsPhoneRowGeometry}
/>

<Story name="A burst in one minute, dark" args={{ theme: "dark" }} play={showsTheMinuteOnce} />

<Story name="A burst in one minute, light" args={{ theme: "light" }} play={showsTheMinuteOnce} />

<Story name="Release notes at row scale, dark" args={{ theme: "dark" }} play={readsAtRowScale} />

<Story name="Release notes at row scale, light" args={{ theme: "light" }} play={readsAtRowScale} />

<Story
  name="Release notes at row scale, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={readsAtRowScale}
/>

<Story name="Admin toolbar, dark" args={{ theme: "dark", admin: true }} play={offersAdd} />

<Story name="Admin toolbar, light" args={{ theme: "light", admin: true }} play={offersAdd} />

<Story name="Add button tooltip, dark" args={{ theme: "dark", admin: true }} play={explainsAdd} />

<Story name="Member toolbar, light" args={{ theme: "light" }} play={hidesAdd} />

<Story name="Filter menu, dark" args={{ theme: "dark" }} play={listsEveryApp} />

<Story
  name="One app, dark"
  args={{ theme: "dark" }}
  parameters={appsPage("?stream=stream-github")}
  play={keepsOneApp}
/>

<Story
  name="Two apps, light"
  args={{ theme: "light" }}
  parameters={appsPage("?stream=stream-github&stream=stream-linear")}
/>

<Story name="Searching titles, dark" args={{ theme: "dark" }} parameters={appsPage("?q=deploy")} />

<Story
  name="No events match, light"
  args={{ theme: "light" }}
  parameters={appsPage("?q=nothing%20like%20this")}
  play={offersClearFilters}
/>

<Story
  name="Subscribed to every app stream, light"
  args={{ theme: "light", subscribed: "all" }}
  play={showsSubscribed("true")}
/>

<Story
  name="Unsubscribed from every app stream, dark"
  args={{ theme: "dark", subscribed: "none" }}
  play={showsSubscribed("false")}
/>

<Story
  name="Subscribed to some app streams, dark"
  args={{ theme: "dark", subscribed: "some" }}
  play={subscribesTheRest}
/>

<Story
  name="New events slide in, dark"
  args={{ theme: "dark", live: true }}
  play={slidesInAtTheTop}
/>

<Story name="Live playground" args={{ theme: "dark", live: true, appendEveryMs: 4000 }} />

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} play={showsOneSkeleton} />

<Story
  name="Loading events, dark"
  args={{ theme: "dark", state: "pagePending" }}
  play={showsOneSkeleton}
/>

<Story
  name="Loading events, phone"
  args={{ theme: "dark", state: "pagePending" }}
  globals={PHONE}
  play={showsOneSkeleton}
/>

<Story
  name="Loading, then events arrive, dark"
  args={{
    theme: "dark",
    sequence: ["loading", "pagePending", "populated"],
    stepMs: SEQUENCE_STEP_MS,
  }}
  play={swapsOnce}
/>

<Story name="Couldn't load, light" args={{ theme: "light", state: "error" }} play={offersRetry} />

<Story
  name="Couldn't load events, dark"
  args={{ theme: "dark", state: "logError" }}
  play={offersRetry}
/>

<Story
  name="Couldn't load events, phone"
  args={{ theme: "dark", state: "logError" }}
  globals={PHONE}
/>

<Story name="Loading, light" args={{ theme: "light", state: "loading" }} play={showsOneSkeleton} />

<Story
  name="Loading events, light"
  args={{ theme: "light", state: "pagePending" }}
  play={showsOneSkeleton}
/>

<Story name="Loading, phone" args={{ theme: "dark", state: "loading" }} globals={PHONE} />

<Story
  name="No app streams, admin, dark"
  args={{ theme: "dark", state: "noStreams", admin: true }}
/>

<Story name="No app streams, member, light" args={{ theme: "light", state: "noStreams" }} />

<Story name="Nothing sent yet, dark" args={{ theme: "dark", state: "quiet" }} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, light" args={{ theme: "light", state: "unseen" }} globals={PHONE} />

<Story
  name="Phone, admin toolbar, dark"
  args={{ theme: "dark", admin: true }}
  globals={PHONE}
  play={offersAdd}
/>

<Story
  name="Phone, member toolbar, light"
  args={{ theme: "light" }}
  globals={PHONE}
  play={hidesAdd}
/>
