<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import { STORY_CIRCLE_SLUG } from "./archiveStoryFixtures";
  import JumpToDate from "./JumpToDate.svelte";

  interface StoryArgs {
    jumpTarget: "found" | "none";
  }

  const WINDOW_END = new Date(2026, 8, 18).getTime();
  const WINDOW_START = WINDOW_END - 90 * 86_400_000;

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Jump to date",
    component: JumpToDate,
    render: template,
    args: { jumpTarget: "found" },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider jumpTarget={args.jumpTarget}>
    <div class="flex justify-end p-3">
      <JumpToDate
        circleSlug={STORY_CIRCLE_SLUG}
        slackChannelIds={undefined}
        windowStart={WINDOW_START}
        windowEnd={WINDOW_END}
      />
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Populated" />

<Story name="No messages after the date" args={{ jumpTarget: "none" }} />
