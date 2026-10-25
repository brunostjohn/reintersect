<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, waitFor, within } from "storybook/test";
  import AgentsPlayground from "./AgentsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Agents",
    component: AgentsPlayground,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const CURRENT_CONVERSATION_PAGE = {
    sveltekit_experimental: {
      state: { page: { state: { activeAgentConversationId: "conversation-5" } } },
    },
  };

  const currentRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll('[data-sidebar-activity^="agent:"]').length;

  const current6HasNoSeeMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(currentRows(canvasElement)).toBe(6));
    await expect(
      canvas.queryByRole("link", { name: m.sidebar_agents_see_more() }),
    ).not.toBeInTheDocument();
  };

  const pinsLeadTheList = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(currentRows(canvasElement)).toBe(7));

    const titles = Array.from(
      canvasElement.querySelectorAll('[data-sidebar-activity^="agent:"] .sidebar-name-title'),
      (title) => title.textContent?.trim(),
    );

    await expect(titles.slice(0, 3)).toStrictEqual([
      "Conversation 8",
      "Conversation 3",
      "Conversation 1",
    ]);
    await expect(canvas.getAllByLabelText(m.agents_pinned())).toHaveLength(2);
  };

  const pinnedRowMenu = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const [first] = await waitFor(() =>
      within(canvasElement).getAllByRole("button", { name: m.common_a11y_conversation_actions() }),
    );

    if (first) await fireEvent.click(first);
    await waitFor(() => body.getByRole("menuitem", { name: m.agents_menu_unpin() }));

    await expect(body.getByRole("menuitem", { name: m.agents_menu_move_pin_down() })).toBeVisible();
    await expect(body.queryByRole("menuitem", { name: m.agents_menu_move_pin_up() })).toBeNull();
  };

  const current7ShowsSeeMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(currentRows(canvasElement)).toBe(6));
    await expect(canvas.getByRole("link", { name: m.sidebar_agents_see_more() })).toBeVisible();
  };
</script>

<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Fits" args={{ state: "fits" }} />
<Story name="Overflow" args={{ state: "overflow" }} />
<Story
  name="Current conversation, no more"
  args={{ state: "current6" }}
  parameters={CURRENT_CONVERSATION_PAGE}
  play={current6HasNoSeeMore}
/>
<Story name="Pinned chats" args={{ state: "pinned" }} play={pinsLeadTheList} />
<Story name="Pinned chat menu" args={{ state: "pinned" }} play={pinnedRowMenu} />
<Story
  name="Current conversation, more hidden"
  args={{ state: "current7" }}
  parameters={CURRENT_CONVERSATION_PAGE}
  play={current7ShowsSeeMore}
/>
