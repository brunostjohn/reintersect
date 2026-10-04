<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveMessageRow from "./ArchiveMessageRow.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";
  import ArchiveThreadReplies from "./ArchiveThreadReplies.svelte";
  import { STORY_CIRCLE_SLUG, STORY_THREAD_PARENT } from "./archiveStoryFixtures";

  interface StoryArgs {
    thread: "loading" | "error" | "empty" | "populated";
    expanded: boolean;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Thread replies",
    component: ArchiveThreadReplies,
    render: template,
    args: { thread: "populated", expanded: true },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider
    thread={args.thread}
    expandedIds={args.expanded ? [STORY_THREAD_PARENT.id] : []}
  >
    <div class="w-[40rem] max-w-full px-4">
      <ArchiveThreadReplies
        message={STORY_THREAD_PARENT}
        circleSlug={STORY_CIRCLE_SLUG}
        provider="slack"
      >
        {#snippet reply(replyMessage, previousReply)}
          <ArchiveMessageRow
            message={replyMessage}
            previous={previousReply}
            circleSlug={STORY_CIRCLE_SLUG}
            provider="slack"
            showChannel={false}
            variant="reply"
          />
        {/snippet}
      </ArchiveThreadReplies>
    </div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Populated" />

<Story name="Collapsed" args={{ expanded: false }} />

<Story name="Loading" args={{ thread: "loading" }} />

<Story name="Error" args={{ thread: "error" }} />

<Story name="Empty" args={{ thread: "empty" }} />
