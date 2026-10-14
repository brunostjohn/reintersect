<script module lang="ts">
  import { customReactionKey } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import ChatAgentReactionPlayground from "./ChatAgentReactionPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Reintersect's reaction",
    component: ChatAgentReactionPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const askedRow = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const row = canvasElement.querySelector<HTMLElement>('[data-chat-message="dm-asked"]');
      if (row === null) throw new Error("No message yet");

      return row;
    }, SETTLE);

  const showsTheChip = async ({ canvasElement }: PlayContext) => {
    const row = await askedRow(canvasElement);

    await waitFor(() => expect(row.querySelector(".reaction-chip")).not.toBeNull(), SETTLE);
  };

  const opensTheMenu = async ({ canvasElement }: PlayContext) => {
    const row = await askedRow(canvasElement);

    await userEvent.hover(row);

    const more = row.querySelector<HTMLElement>("[data-chat-actions] button:last-of-type");
    if (more !== null) await userEvent.click(more);
  };
</script>

<Story name="Reintersect reacted, dark" args={{ theme: "dark" }} play={showsTheChip} />

<Story name="Reintersect reacted, light" args={{ theme: "light" }} play={showsTheChip} />

<Story name="Menu removes Reintersect's reaction" args={{ theme: "dark" }} play={opensTheMenu} />

<Story
  name="The other person asked, you can still remove it"
  args={{ theme: "dark", byViewer: false }}
  play={opensTheMenu}
/>

<Story
  name="Two reactions, one menu item each"
  args={{ theme: "dark", emojis: ["👍", "🎉"] }}
  play={opensTheMenu}
/>

<Story
  name="A workspace emoji is named in the menu"
  args={{ theme: "dark", emojis: [customReactionKey("emoji-1")] }}
  play={opensTheMenu}
/>

<Story
  name="Chip shared with the other person"
  args={{ theme: "dark", sharedChip: true }}
  play={opensTheMenu}
/>

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} play={showsTheChip} />
