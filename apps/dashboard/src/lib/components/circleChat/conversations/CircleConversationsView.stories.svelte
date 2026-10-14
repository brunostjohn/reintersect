<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import ConversationsPlayground from "./ConversationsPlayground.svelte";
  import { CONVERSATIONS_PERSON_FILTER_LIMIT } from "./conversationPeople";
  import { STORY_LONG_STATUS_ID, STORY_LONG_STATUS_LABEL } from "./conversationsStoryViews";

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

  const pendingLine = (canvasElement: HTMLElement) =>
    canvasElement.querySelector("[data-conversation-row] [data-smart-line-pending]");

  const createsTheDescription = ({ canvasElement }: PlayContext) =>
    waitFor(() =>
      expect(pendingLine(canvasElement)?.textContent?.trim()).toBe(
        m.circle_chat_smart_line_pending(),
      ),
    );

  const leavesTheLineOut = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-conversation-row]")).not.toBeNull(),
    );
    await expect(pendingLine(canvasElement)).toBeNull();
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
</script>

<Story name="All, dark" args={{ theme: "dark" }} />

<Story name="All, light" args={{ theme: "light" }} />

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

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Error, dark" args={{ theme: "dark", state: "error" }} />

<Story name="Row actions on right-click, dark" args={{ theme: "dark" }} play={rightClickRow} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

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
  name="Creating description, dark"
  args={{ theme: "dark", describing: "pending" }}
  play={createsTheDescription}
/>

<Story
  name="Creating description, light"
  args={{ theme: "light", describing: "pending" }}
  play={createsTheDescription}
/>

<Story
  name="Phone, creating description, dark"
  args={{ theme: "dark", describing: "pending" }}
  globals={PHONE}
  play={createsTheDescription}
/>

<Story
  name="No description after the window, dark"
  args={{ theme: "dark", describing: "expired" }}
  play={leavesTheLineOut}
/>
