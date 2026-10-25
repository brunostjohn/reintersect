<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import PaneMemoTopicRowPlayground from "./PaneMemoTopicRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane voice memo topic",
    component: PaneMemoTopicRowPlayground,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const linksToMemo = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole("link", { name: "Came up in Test User 1's voice memo" });

    expect(link.getAttribute("href")).toContain("comment-memo");
    await waitFor(() => expect(canvas.getByText("Senior designer hiring")).toBeVisible());
  };
</script>

<Story
  name="Someone else's memo, dark"
  args={{ theme: "dark", state: "theirs" }}
  play={linksToMemo}
/>

<Story name="Someone else's memo, light" args={{ theme: "light", state: "theirs" }} />

<Story name="Your memo, dark" args={{ theme: "dark", state: "yours" }} />

<Story name="Memo you can't read, dark" args={{ theme: "dark", state: "unreadable" }} />

<Story name="Phone, dark" args={{ theme: "dark", state: "theirs" }} globals={PHONE} />
