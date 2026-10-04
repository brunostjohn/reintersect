<script lang="ts">
  import type { CirclePost } from "./types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import NotificationItemPlayground from "$lib/components/notifications/NotificationItemPlayground.svelte";
  import { provideCircleNotificationState } from "./circleNotificationState.svelte";
  import MessageBoardPostPreview from "./MessageBoardPostPreview.svelte";
  import { POST, POST_EVENT_ID, REPLY_EVENT_ID } from "./messageBoardPostPreviewFixtures";

  interface Props {
    post?: CirclePost;
    comparison?: CirclePost;
    lastLookActivityId: string | null | undefined;
  }

  const { post = POST, comparison, lastLookActivityId }: Props = $props();

  const posts = $derived(comparison === undefined ? [post] : [post, comparison]);

  setIsPhoneContext();
  provideCircleNotificationState(() => "relevant");
</script>

<NotificationItemPlayground>
  <Tooltip.Provider>
    <div class="mx-auto max-w-2xl p-6">
      {#each posts as entry (entry.id)}
        <MessageBoardPostPreview
          post={entry}
          {lastLookActivityId}
          currentActivityId={REPLY_EVENT_ID}
          feedEventId={POST_EVENT_ID}
          teamSlug="product"
        />
      {/each}
    </div>
  </Tooltip.Provider>
</NotificationItemPlayground>
