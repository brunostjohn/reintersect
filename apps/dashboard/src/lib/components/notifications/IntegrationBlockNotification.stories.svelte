<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GlobalNotificationDisplay from "./GlobalNotificationDisplay.svelte";
  import NotificationItem from "./NotificationItem.svelte";
  import { storyNotification } from "./NotificationItemPlayground.svelte";
  import NotificationItemSkeleton from "./NotificationItemSkeleton.svelte";
  import NotificationItemStoryFrame from "./NotificationItemStoryFrame.svelte";
  import { INTEGRATION_BLOCK_NOTIFY_WORKFLOW } from "./notificationVisual";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/App block notification",
    component: NotificationItem,
    parameters: { layout: "fullscreen" },
  });

  const BLOCK_DATA = {
    blockId: "block-story",
    appId: "app-acme-deploys",
    appName: "Acme Deploys",
    circleId: "circle-story",
    postId: "post-story",
  };

  const WITH_ICON = storyNotification({
    id: "notification-app-block-icon",
    subject: "Acme Deploys · Ship web 4211 to production?",
    body: "Fabia voted go. You're the last approver.",
    createdAt: Date.now(),
    workflow: INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
    data: { ...BLOCK_DATA, appIconAssetId: "appIcons/app-acme-deploys/icon.png" },
  });

  const INITIAL_FALLBACK = storyNotification({
    id: "notification-app-block-initial",
    subject: "Acme Deploys · Rollback finished for api 993",
    body: "The previous release is serving traffic again.",
    createdAt: Date.now(),
    workflow: INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
    data: { ...BLOCK_DATA, appIconAssetId: null },
  });

  const READ = storyNotification({
    id: "notification-app-block-read",
    subject: "Acme Deploys · Canary 4208 is healthy",
    body: "Error rate stayed under the threshold for 30 minutes.",
    createdAt: Date.now(),
    isRead: true,
    workflow: INTEGRATION_BLOCK_NOTIFY_WORKFLOW,
    data: { ...BLOCK_DATA, appIconAssetId: null },
  });
</script>

<Story asChild name="Loading">
  <NotificationItemStoryFrame>
    <NotificationItemSkeleton />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="With app icon">
  <NotificationItemStoryFrame>
    <NotificationItem notification={WITH_ICON} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Initial fallback">
  <NotificationItemStoryFrame>
    <NotificationItem notification={INITIAL_FALLBACK} />
    <NotificationItem notification={READ} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Banner">
  <NotificationItemStoryFrame>
    <GlobalNotificationDisplay notification={WITH_ICON} />
    <GlobalNotificationDisplay notification={INITIAL_FALLBACK} />
  </NotificationItemStoryFrame>
</Story>
