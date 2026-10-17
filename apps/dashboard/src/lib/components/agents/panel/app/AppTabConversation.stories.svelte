<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import AppTabConversationPlayground from "./AppTabConversationPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Panel/App tab in a conversation",
    component: AppTabConversationPlayground,
    parameters: { layout: "centered" },
  });

  const openStandupPollCard = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByRole("region", { name: "Standup Poll" });

    await userEvent.click(within(card).getByRole("link", { name: "Open playground" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Standup Poll, switch app" })).toBeTruthy(),
    );
  };
</script>

<Story name="Auto-opened next to the transcript" args={{ scenario: "autoOpen" }} />
<Story
  name="Preview card focuses the tab"
  args={{ scenario: "cardFocus" }}
  play={openStandupPollCard}
/>
