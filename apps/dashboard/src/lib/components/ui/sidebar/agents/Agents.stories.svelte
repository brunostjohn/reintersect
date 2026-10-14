<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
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
      state: { page: { state: { activeAgentConversationId: "conversation-10" } } },
    },
  };

  const currentRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll('[data-sidebar-activity^="agent:"]').length;

  const current11HasNoSeeMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(currentRows(canvasElement)).toBe(11));
    await expect(
      canvas.queryByRole("link", { name: m.sidebar_agents_see_more() }),
    ).not.toBeInTheDocument();
  };

  const current12ShowsSeeMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(currentRows(canvasElement)).toBe(11));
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
  args={{ state: "current11" }}
  parameters={CURRENT_CONVERSATION_PAGE}
  play={current11HasNoSeeMore}
/>
<Story
  name="Current conversation, more hidden"
  args={{ state: "current12" }}
  parameters={CURRENT_CONVERSATION_PAGE}
  play={current12ShowsSeeMore}
/>
