<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { CircleChatNotificationScenario } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import { CIRCLE_CHAT_NOTIFICATION_SCENARIOS } from "./circleChatNotificationFixtures";
  import NotificationItem from "./NotificationItem.svelte";
  import NotificationItemPlayground from "./NotificationItemPlayground.svelte";
  import NotificationItemSkeleton from "./NotificationItemSkeleton.svelte";

  interface Props {
    scenario: CircleChatNotificationScenario;
    theme?: StoryTheme;
  }

  const { scenario, theme }: Props = $props();

  setIsPhoneContext();
  provideCircleFeedPageSize();

  const rows = $derived(CIRCLE_CHAT_NOTIFICATION_SCENARIOS[scenario]);
</script>

<NotificationItemPlayground>
  <PrimitiveStoryFrame {theme}>
    <div class="mx-auto w-full max-w-[704px] px-4 py-6 sm:px-10" data-notification-story={scenario}>
      {#if scenario === "loading"}
        <NotificationItemSkeleton />
        <NotificationItemSkeleton />
        <NotificationItemSkeleton />
      {:else}
        {#each rows as notification (notification.id)}
          <NotificationItem {notification} previousNotification={null} nextNotification={null} />
        {/each}
      {/if}
    </div>
  </PrimitiveStoryFrame>
</NotificationItemPlayground>
