<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerChatDaySeparator from "./ViewerChatDaySeparator.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";

  const DAY_MS = 86_400_000;
  const PAST = "2025-03-14T12:00:00.000Z";

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat day separator",
    component: ViewerChatDaySeparator,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Today, yesterday and an older day"
  play={async ({ canvasElement }) => {
    const days = within(canvasElement).getAllByTestId("connect-viewer-chat-day");

    await expect(days).toHaveLength(3);
    await expect(days[0]).toHaveTextContent("Today");
    await expect(days[1]).toHaveTextContent("Yesterday");
    await expect(days[2]).toHaveTextContent(/2025/);
  }}
>
  <ViewerStoryFrame>
    <div class="-mx-2 flex flex-col">
      <ViewerChatDaySeparator at={new Date().toISOString()} />
      <ViewerChatDaySeparator at={new Date(Date.now() - DAY_MS).toISOString()} />
      <ViewerChatDaySeparator at={PAST} />
    </div>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="At the content edge, without the avatar gutter"
  play={async ({ canvasElement }) => {
    const day = within(canvasElement).getByTestId("connect-viewer-chat-day");
    const edge = day.parentElement?.getBoundingClientRect().left ?? 0;
    const label = day.querySelector("time")?.getBoundingClientRect().left ?? 0;

    await expect(day).toHaveAttribute("data-inset", "false");
    await expect(label - edge).toBeCloseTo(8, 0);
  }}
>
  <ViewerStoryFrame>
    <div class="-mx-2 flex flex-col">
      <ViewerChatDaySeparator at={new Date().toISOString()} inset={false} />
    </div>
  </ViewerStoryFrame>
</Story>
