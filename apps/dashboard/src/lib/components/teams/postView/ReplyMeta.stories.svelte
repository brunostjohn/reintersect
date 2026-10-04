<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ReplyMetaPlayground from "./ReplyMetaPlayground.svelte";
  import ReplySkeleton from "./ReplySkeleton.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply rows",
    component: ReplyMetaPlayground,
    parameters: { layout: "fullscreen" },
  });

  const centre = (element: Element) => {
    const { top, height } = element.getBoundingClientRect();

    return top + height / 2;
  };
</script>

<Story
  name="Read and unread side by side"
  args={{ thread: "shared", unread: "compare" }}
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getAllByText("Rocicorp · Slack")).toHaveLength(2);
  await expect(canvas.getAllByText("Acme")).toHaveLength(2);
  await expect(canvas.getAllByText("Internal")).toHaveLength(2);
  await expect(canvas.getAllByText("New")).toHaveLength(4);
  const [, internalLabel] = canvas.getAllByText("Internal");
  const internal = internalLabel?.parentElement;
  const unread = internal?.parentElement?.querySelector(":scope > :last-child");
  await expect(unread?.textContent?.trim()).toBe("New");
  await expect(internal?.getBoundingClientRect().height).toBe(unread?.getBoundingClientRect().height);
  await expect(Math.abs(centre(internal ?? canvasElement) - centre(unread ?? canvasElement))).toBeLessThan(0.5);
}}
/>

<Story name="All read" args={{ thread: "shared", unread: "none" }} />

<Story name="All unread" args={{ thread: "shared", unread: "all" }} />

<Story name="Internal thread" args={{ thread: "internal", unread: "compare" }} />

<Story name="Phone width, unread" args={{ thread: "shared", unread: "all", compact: true }} />

<Story asChild name="Loading">
  <div class="bg-background py-6 text-foreground">
    <ReplySkeleton />
  </div>
</Story>
