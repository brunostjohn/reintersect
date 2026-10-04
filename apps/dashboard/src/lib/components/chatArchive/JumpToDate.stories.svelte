<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { STORY_CIRCLE_SLUG } from "./archiveStoryFixtures";
  import JumpToDate from "./JumpToDate.svelte";

  interface StoryArgs {
    jumpTarget: "found" | "none";
  }

  const WINDOW_END = new Date(2026, 8, 18).getTime();
  const WINDOW_START = WINDOW_END - 90 * 86_400_000;

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Jump to date",
    component: JumpToDate,
    render: template,
    args: { jumpTarget: "found" },
  });

  const openCalendar = async (canvasElement: HTMLElement) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(await body.findByRole("button", { name: m.chat_archive_jump_to_date() }));

    return body;
  };
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider jumpTarget={args.jumpTarget}>
    <div class="flex justify-end p-3">
      <JumpToDate
        circleSlug={STORY_CIRCLE_SLUG}
        provider="slack"
        sourceChannelIds={undefined}
        windowStart={WINDOW_START}
        windowEnd={WINDOW_END}
      />
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story
  name="Populated"
  play={async ({ canvasElement }) => {
    const body = await openCalendar(canvasElement);

    await expect(await body.findByRole("button", { name: /September 15/ })).toBeVisible();
  }}
/>

<Story
  name="No messages after the date"
  args={{ jumpTarget: "none" }}
  play={async ({ canvasElement }) => {
    const body = await openCalendar(canvasElement);

    await userEvent.click(await body.findByRole("button", { name: /September 15/ }));
    await expect(await body.findByText(m.chat_archive_jump_no_messages())).toBeVisible();
  }}
/>
