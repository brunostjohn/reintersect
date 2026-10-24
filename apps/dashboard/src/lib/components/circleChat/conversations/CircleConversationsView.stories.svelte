<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import { WAITING_ON_YOU } from "$lib/components/circleChat/pane/paneStorySpecs";
  import ConversationsPlayground from "./ConversationsPlayground.svelte";
  import { CONVERSATIONS_PERSON_FILTER_LIMIT } from "./conversationPeople";
  import {
    STORY_HIDDEN_LINE_ID,
    STORY_LONG_STATUS_ID,
    STORY_LONG_STATUS_LABEL,
  } from "./conversationsStoryViews";
  import {
    STORY_ENGAGED_ONE_PERSON_IDS,
    STORY_ENGAGEMENT_CARD_IDS,
    STORY_UNENGAGED_IDS,
  } from "./unengagedStoryCards";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Conversations",
    component: ConversationsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const MENU_ROW = 2;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const hidesTheLine = async ({ canvasElement }: PlayContext) => {
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-conversation-row="${STORY_HIDDEN_LINE_ID}"]`,
      );
      expect(found).not.toBeNull();
      return found;
    });

    await expect(row?.querySelector("[data-conversation-row-description]")).toBeNull();
    await expect(row?.querySelector("[data-status-chip]")).not.toBeNull();
    await expect(canvasElement.querySelector("[data-conversation-row-description]")).not.toBeNull();
  };

  const rowContentFits = async ({ canvasElement }: PlayContext) => {
    const dot = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-conversation-unread]");
      expect(found).not.toBeNull();
      return found;
    });
    const title = dot?.parentElement;
    const row = dot?.closest<HTMLElement>("[data-conversation-row]");
    const anchor = dot?.closest("a");
    const status = row?.querySelector<HTMLElement>("[data-status-chip]");

    if (!(dot && title && row && anchor && status))
      throw new Error("The unread conversation row is incomplete");

    const dotBounds = dot.getBoundingClientRect();
    const titleBounds = title.getBoundingClientRect();
    const rowBounds = row.getBoundingClientRect();
    const statusBounds = status.getBoundingClientRect();

    await expect(
      Math.abs(dotBounds.top + dotBounds.height / 2 - titleBounds.top - titleBounds.height / 2),
    ).toBeLessThanOrEqual(1);
    await expect(getComputedStyle(anchor).position).toBe("static");
    await expect(statusBounds.bottom).toBeLessThanOrEqual(rowBounds.bottom);
    await expect(
      statusBounds.top >= titleBounds.bottom ||
        statusBounds.bottom <= titleBounds.top ||
        statusBounds.left >= titleBounds.right ||
        statusBounds.right <= titleBounds.left,
    ).toBe(true);
  };

  const expectRowActions = async (canvasElement: HTMLElement) => {
    await expect(
      await within(canvasElement.ownerDocument.body).findByText(m.common_actions_copy_link()),
    ).toBeVisible();
  };

  const rightClickRow = async ({ canvasElement }: PlayContext) => {
    const area = await waitFor(() => {
      const row = canvasElement
        .querySelectorAll<HTMLElement>("[data-conversation-row] > div")
        .item(MENU_ROW);

      expect(row).not.toBeNull();

      return row;
    });
    const { left, top } = area.getBoundingClientRect();

    await fireEvent.contextMenu(area, { clientX: left + 160, clientY: top + 16 });
    await expectRowActions(canvasElement);
  };

  const descriptionShowsWhyAndTitleOpensConversation = async ({ canvasElement }: PlayContext) => {
    const row = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        '[data-conversation-row="post-rate-limits"]',
      );

      expect(found).not.toBeNull();

      return found;
    });

    if (row === null) throw new Error("The conversation row was not rendered");

    const description = row.querySelector<HTMLElement>("[data-conversation-row-description]");

    if (description === null) throw new Error("The conversation description was not rendered");

    await expect(description.querySelector("[data-smart-line-text]")?.textContent?.trim()).toBe(
      WAITING_ON_YOU.whereStands,
    );
    await expect(row.querySelector("[data-smart-line-pending]")).toBeNull();
    const whyTrigger = description.querySelector<HTMLElement>("[data-smart-line]");

    if (whyTrigger === null) throw new Error("The conversation description has no why trigger");

    const body = within(canvasElement.ownerDocument.body);
    const whyLabel = m.circle_chat_smart_line_why_label();

    await userEvent.hover(whyTrigger);
    const why = await body.findByRole("dialog", { name: whyLabel }, { timeout: 3000 });
    await expect(why).toHaveTextContent("Bramble is asking before they build their sync");

    await userEvent.unhover(whyTrigger);
    await waitFor(() => expect(body.queryByRole("dialog", { name: whyLabel })).toBeNull());

    const title = row.querySelector<HTMLAnchorElement>('a[data-sveltekit-preload-data="off"]');

    if (title === null) throw new Error("The conversation title was not rendered");

    await userEvent.click(title);
    await waitFor(() => expect(row.querySelector('a[aria-current="true"]')).not.toBeNull());
  };

  const tapRowEllipsis = async ({ canvasElement }: PlayContext) => {
    const buttons = await waitFor(() => {
      const found = within(canvasElement).getAllByRole("button", {
        name: m.common_a11y_conversation_actions(),
      });

      expect(found.length).toBeGreaterThan(MENU_ROW);

      return found;
    });

    await userEvent.click(buttons[MENU_ROW]);
    await expectRowActions(canvasElement);
  };

  const switchesDisplayAndKeepsFilters = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const getSnapshot = () => ({
      status: canvasElement
        .querySelector("[data-conversations-status-filter]")
        ?.textContent?.trim(),
      person: canvasElement
        .querySelector("[data-conversations-person-filter]")
        ?.textContent?.trim(),
      query: canvasElement.querySelector<HTMLInputElement>('input[type="search"]')?.value,
    });
    await waitFor(() =>
      expect(getSnapshot()).toEqual({
        status: m.circle_chat_status_phase({ phase: "waiting" }),
        person: "Kai",
        query: "rate",
      }),
    );
    const before = getSnapshot();

    for (const display of ["table", "board", "list"] as const) {
      await userEvent.click(
        await within(canvasElement).findByRole("button", {
          name: m.circle_chat_views_conversations_display(),
        }),
      );
      await userEvent.click(
        await body.findByRole("menuitemradio", {
          name: m.circle_chat_views_conversations_display_option({ display }),
        }),
      );
      await waitFor(() =>
        expect(
          canvasElement.querySelector(`[data-conversations-layout="${display}"]`),
        ).not.toBeNull(),
      );
      await expect(getSnapshot()).toEqual(before);

      if (display === "table") {
        await expect(
          canvasElement.querySelector("[data-conversations-table-header]"),
        ).not.toBeNull();
        await expect(
          canvasElement.querySelector(
            '[data-conversation-row="post-rate-limits"] [data-conversation-row-description]',
          ),
        ).toBeNull();
      }

      if (display === "list") {
        await expect(
          canvasElement
            .querySelector(
              '[data-conversation-row="post-rate-limits"] [data-conversation-row-description] [data-smart-line-text]',
            )
            ?.textContent?.trim(),
        ).toBe(WAITING_ON_YOU.whereStands);
      }
    }
  };

  const phoneKeepsListAndHidesDisplay = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-conversations-layout="list"]')).not.toBeNull(),
    );
    await expect(
      within(canvasElement).queryByRole("button", {
        name: m.circle_chat_views_conversations_display(),
      }),
    ).toBeNull();
    const description = canvasElement.querySelector<HTMLElement>(
      "[data-conversation-row-description]",
    );

    if (description === null) throw new Error("The phone list has no conversation description");

    const row = description.closest<HTMLElement>("[data-conversation-row]") ?? null;

    if (row === null) throw new Error("The phone list has no conversation row");

    const title = row.querySelector<HTMLAnchorElement>('a[data-sveltekit-preload-data="off"]');
    const status = row.querySelector<HTMLElement>("[data-status-chip]");
    const menu = row.querySelector<HTMLButtonElement>("[data-conversation-row-menu]");
    const summary = description.querySelector<HTMLElement>("[data-smart-line-text]");
    const timestamp = row.querySelector<HTMLElement>("p.text-end");

    if (
      title === null ||
      status === null ||
      menu === null ||
      summary === null ||
      timestamp === null
    )
      throw new Error("The phone conversation row is missing mobile list content");

    const titleBounds = title.getBoundingClientRect();
    const descriptionBounds = description.getBoundingClientRect();
    const statusBounds = status.getBoundingClientRect();
    const menuBounds = menu.getBoundingClientRect();
    const timestampBounds = timestamp.getBoundingClientRect();

    await expect(Math.abs(titleBounds.left - descriptionBounds.left)).toBeLessThanOrEqual(1);
    await expect(Math.abs(titleBounds.left - statusBounds.left)).toBeLessThanOrEqual(1);
    await expect(titleBounds.right).toBeLessThanOrEqual(menuBounds.left);
    await expect(menuBounds.width).toBeGreaterThanOrEqual(44);
    await expect(menuBounds.height).toBeGreaterThanOrEqual(44);
    await expect(statusBounds.height).toBeGreaterThanOrEqual(44);
    await expect(menuBounds.top).toBeLessThanOrEqual(titleBounds.top + 4);
    await expect(timestampBounds.right).toBeGreaterThan(menuBounds.left + menuBounds.width / 2);
    await expect(getComputedStyle(summary).getPropertyValue("-webkit-line-clamp")).toBe("2");
    await rowContentFits({ canvasElement });
  };

  const openLongStatusMenu = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: m.circle_chat_views_conversations_status_menu(),
      }),
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitemradio", {
        name: STORY_LONG_STATUS_LABEL,
      }),
    ).toBeVisible();
  };

  const findsAPersonInACrowd = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: m.circle_chat_views_conversations_person_menu(),
      }),
    );
    await expect(
      await body.findByPlaceholderText(m.circle_chat_views_conversations_person_search()),
    ).toHaveFocus();
    await expect(body.getAllByRole("menuitemradio").length).toBeLessThanOrEqual(
      CONVERSATIONS_PERSON_FILTER_LIMIT + 1,
    );
    await userEvent.keyboard("teammate 437");
    await expect(await body.findByRole("menuitemradio", { name: "Teammate 437" })).toBeVisible();
  };

  const openFilters = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() =>
      within(canvasElement).getByRole("button", {
        name: new RegExp(m.circle_chat_views_conversations_filters()),
      }),
    );

    await userEvent.click(trigger);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("button", {
        name: m.circle_chat_views_conversations_status_any(),
      }),
    ).toBeVisible();
  };

  const UNENGAGED_COUNT = STORY_UNENGAGED_IDS.length;

  const conversationIn = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector(`[data-conversation-row="${id}"], [data-board-card="${id}"]`);

  const unengagedToggle = (canvasElement: HTMLElement) =>
    canvasElement.querySelector("[data-conversations-unengaged]");

  const expectUnengagedShown = (canvasElement: HTMLElement, shown: boolean) =>
    waitFor(() => {
      expect(
        STORY_ENGAGED_ONE_PERSON_IDS.map((id) => conversationIn(canvasElement, id) !== null),
      ).toEqual(STORY_ENGAGED_ONE_PERSON_IDS.map(() => true));
      expect(STORY_UNENGAGED_IDS.map((id) => conversationIn(canvasElement, id) !== null)).toEqual(
        STORY_UNENGAGED_IDS.map(() => shown),
      );
    });

  const hidesUnengaged = async ({ canvasElement }: PlayContext) => {
    await expectUnengagedShown(canvasElement, false);
    await expect(unengagedToggle(canvasElement)).toHaveTextContent(
      m.circle_chat_views_conversations_unengaged_show({ count: UNENGAGED_COUNT }),
    );
  };

  const showsUnengaged = async ({ canvasElement }: PlayContext) => {
    await expectUnengagedShown(canvasElement, true);
    await expect(unengagedToggle(canvasElement)).toHaveTextContent(
      m.circle_chat_views_conversations_unengaged_hide({ count: UNENGAGED_COUNT }),
    );
  };

  const togglesUnengaged = async ({ canvasElement }: PlayContext) => {
    await hidesUnengaged({ canvasElement });
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: m.circle_chat_views_conversations_unengaged_show({ count: UNENGAGED_COUNT }),
      }),
    );
    await showsUnengaged({ canvasElement });
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: m.circle_chat_views_conversations_unengaged_hide({ count: UNENGAGED_COUNT }),
      }),
    );
    await hidesUnengaged({ canvasElement });
  };

  const showsUnengagedFromEmpty = async ({ canvasElement }: PlayContext) => {
    const empty = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        '[data-conversations-empty="unengaged"]',
      );

      expect(found).not.toBeNull();

      return found;
    });

    if (empty === null) throw new Error("The unengaged empty state was not rendered");

    await expect(empty).toHaveTextContent(
      m.circle_chat_views_conversations_empty_unengaged({ count: UNENGAGED_COUNT }),
    );
    await userEvent.click(
      within(empty).getByRole("button", {
        name: m.circle_chat_views_conversations_empty_unengaged_show({ count: UNENGAGED_COUNT }),
      }),
    );
    await waitFor(() =>
      expect(STORY_UNENGAGED_IDS.map((id) => conversationIn(canvasElement, id) !== null)).toEqual(
        STORY_UNENGAGED_IDS.map(() => true),
      ),
    );
  };

  const keepsUnengagedWithoutToggle =
    (ids: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      await waitFor(() =>
        expect(ids.map((id) => conversationIn(canvasElement, id) !== null)).toEqual(
          ids.map(() => true),
        ),
      );
      await expect(unengagedToggle(canvasElement)).toBeNull();
    };
</script>

<Story name="All, dark" args={{ theme: "dark" }} />

<Story
  name="List, populated"
  args={{ theme: "dark", initialDisplay: "list" }}
  play={rowContentFits}
/>

<Story
  name="Description shows why; title opens conversation"
  args={{ theme: "dark", initialDisplay: "list" }}
  play={descriptionShowsWhyAndTitleOpensConversation}
/>

<Story name="Board, populated" args={{ theme: "dark", initialDisplay: "board" }} />

<Story
  name="Table, populated"
  args={{ theme: "dark", initialDisplay: "table" }}
  play={rowContentFits}
/>

<Story name="All, light" args={{ theme: "light" }} />

<Story
  name="List, line not worth showing, dark"
  args={{ theme: "dark", initialDisplay: "list", lineHidden: true }}
  play={hidesTheLine}
/>

<Story
  name="List, line not worth showing, light"
  args={{ theme: "light", initialDisplay: "list", lineHidden: true }}
  play={hidesTheLine}
/>

<Story
  name="Phone, line not worth showing, dark"
  args={{ theme: "dark", initialDisplay: "list", lineHidden: true }}
  globals={PHONE}
  play={hidesTheLine}
/>

<Story name="Needs me, dark" args={{ theme: "dark", filters: { tab: "needsMe" } }} />

<Story name="Agent working, dark" args={{ theme: "dark", filters: { tab: "agentWorking" } }} />

<Story name="Done this week, dark" args={{ theme: "dark", filters: { tab: "doneSince" } }} />

<Story name="Filtered by status, dark" args={{ theme: "dark", filters: { status: "done" } }} />

<Story
  name="Filtered by a generated status, light"
  args={{ theme: "light", filters: { status: "cs-in-review" } }}
/>

<Story name="Long status name, dark" args={{ theme: "dark", longStatus: true }} />

<Story
  name="Filtered by a long status, light"
  args={{ theme: "light", longStatus: true, filters: { status: STORY_LONG_STATUS_ID } }}
/>

<Story
  name="Long status name, status menu open, dark"
  args={{ theme: "dark", longStatus: true }}
  play={openLongStatusMenu}
/>

<Story
  name="Filtered by person, dark"
  args={{ theme: "dark", filters: { person: "member-mira" } }}
/>

<Story
  name="Search with no results, dark"
  args={{ theme: "dark", filters: { query: "kubernetes" } }}
/>

<Story name="With the pane open, dark" args={{ theme: "dark", openKey: "rate-limits" }} />

<Story name="Empty circle, dark" args={{ theme: "dark", state: "empty" }} />

<Story name="Board, empty" args={{ theme: "dark", state: "empty", initialDisplay: "board" }} />

<Story name="Table, empty" args={{ theme: "dark", state: "empty", initialDisplay: "table" }} />

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Board, loading" args={{ theme: "dark", state: "loading", initialDisplay: "board" }} />

<Story name="Table, loading" args={{ theme: "dark", state: "loading", initialDisplay: "table" }} />

<Story name="Error, dark" args={{ theme: "dark", state: "error" }} />

<Story name="Board, error" args={{ theme: "dark", state: "error", initialDisplay: "board" }} />

<Story name="Table, error" args={{ theme: "dark", state: "error", initialDisplay: "table" }} />

<Story name="Row actions on right-click, dark" args={{ theme: "dark" }} play={rightClickRow} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story
  name="Phone keeps list and hides Board option"
  args={{ theme: "dark", initialDisplay: "board" }}
  globals={PHONE}
  play={phoneKeepsListAndHidesDisplay}
/>

<Story name="Many conversations, dark" args={{ theme: "dark", count: 300 }} />

<Story
  name="Hundreds of members, person search, dark"
  args={{ theme: "dark", crowd: true }}
  play={findsAPersonInACrowd}
/>

<Story
  name="Hundreds of members, phone filters, light"
  args={{ theme: "light", crowd: true }}
  globals={PHONE}
  play={openFilters}
/>

<Story name="Many conversations, phone" args={{ theme: "dark", count: 300 }} globals={PHONE} />

<Story
  name="Phone row actions, light"
  args={{ theme: "light" }}
  globals={PHONE}
  play={tapRowEllipsis}
/>

<Story
  name="Phone filtered by status and person, light"
  args={{ theme: "light", filters: { status: "cs-in-review", person: "member-mira" } }}
  globals={PHONE}
/>

<Story name="Phone filters, dark" args={{ theme: "dark" }} globals={PHONE} play={openFilters} />

<Story
  name="Phone filters in use, light"
  args={{ theme: "light", filters: { status: "waiting", person: "member-mira" } }}
  globals={PHONE}
  play={openFilters}
/>

<Story
  name="Phone with the pane open, light"
  args={{ theme: "light", openKey: "webhook-timeouts" }}
  globals={PHONE}
/>

<Story
  name="Display switching preserves status, person, and query"
  args={{
    theme: "dark",
    initialDisplay: "list",
    filters: { status: "waiting", person: "member-kai", query: "rate" },
  }}
  play={switchesDisplayAndKeepsFilters}
/>

<Story
  name="Table default and spaced display selector"
  args={{ theme: "dark" }}
  play={async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-conversations-layout="table"]')).not.toBeNull(),
    );
    await userEvent.click(within(canvasElement).getByRole("button", {
      name: m.circle_chat_views_conversations_display(),
    }));
    const option = await within(canvasElement.ownerDocument.body).findByRole("menuitemradio", {
      name: m.circle_chat_views_conversations_display_option({ display: "table" }),
    });
    await expect(option).toHaveAttribute("aria-checked", "true");
    await expect(getComputedStyle(option).columnGap).toBe("8px");
  }}
/>

<Story
  name="Table, unengaged conversations hidden"
  args={{ theme: "dark", unengaged: "mixed" }}
  play={hidesUnengaged}
/>

<Story
  name="Table, unengaged conversations shown"
  args={{ theme: "dark", unengaged: "mixed", filters: { showUnengaged: true } }}
  play={showsUnengaged}
/>

<Story
  name="Board, unengaged conversations hidden"
  args={{ theme: "dark", initialDisplay: "board", unengaged: "mixed" }}
  play={hidesUnengaged}
/>

<Story
  name="Board, unengaged conversations shown"
  args={{
    theme: "dark",
    initialDisplay: "board",
    unengaged: "mixed",
    filters: { showUnengaged: true },
  }}
  play={showsUnengaged}
/>

<Story
  name="Table, engaged conversations from one person stay visible, light"
  args={{ theme: "light", unengaged: "mixed", filters: { person: "member-ada" } }}
  play={hidesUnengaged}
/>

<Story
  name="Table, showing and hiding unengaged conversations"
  args={{ theme: "dark", unengaged: "mixed" }}
  play={togglesUnengaged}
/>

<Story
  name="Table, only unengaged conversations"
  args={{ theme: "dark", unengaged: "only" }}
  play={showsUnengagedFromEmpty}
/>

<Story
  name="Board, only unengaged conversations"
  args={{ theme: "dark", initialDisplay: "board", unengaged: "only" }}
  play={showsUnengagedFromEmpty}
/>

<Story
  name="Search finds an unengaged conversation"
  args={{ theme: "dark", unengaged: "mixed", filters: { query: "flaky" } }}
  play={keepsUnengagedWithoutToggle([STORY_ENGAGEMENT_CARD_IDS.flakyTest])}
/>

<Story
  name="Needs me keeps unengaged conversations"
  args={{ theme: "dark", unengaged: "mixed", filters: { tab: "needsMe" } }}
  play={keepsUnengagedWithoutToggle([STORY_ENGAGEMENT_CARD_IDS.flakyTest])}
/>

<Story
  name="List keeps unengaged conversations"
  args={{ theme: "dark", initialDisplay: "list", unengaged: "mixed" }}
  play={keepsUnengagedWithoutToggle(STORY_UNENGAGED_IDS)}
/>
