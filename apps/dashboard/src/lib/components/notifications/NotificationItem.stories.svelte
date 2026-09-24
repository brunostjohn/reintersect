<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NotificationItem from "./NotificationItem.svelte";
  import NotificationItemPlayground, {
    storyNotification,
  } from "./NotificationItemPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Notification row",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10";

  const TODAY = Date.now();

  const UNSCORED = storyNotification({
    id: "notification-unscored",
    subject: "New conversation in 🎨Brand",
    body: "Marta posted the revised wordmark and asked for a call before Thursday.",
    createdAt: TODAY,
  });

  const SCORED = storyNotification({
    id: "notification-scored",
    subject: "New conversation in 🎛️Design systems",
    body: "Fabia wants the settings rewrite to land before the mobile shell, and asked who owns the memory cards.",
    createdAt: TODAY,
    relevance: 0.82,
  });

  const AT_THRESHOLD = storyNotification({
    id: "notification-threshold",
    subject: "New conversation in 🧠Agent memory",
    body: "Austin is rebuilding the extraction window and needs a decision on the entity index before Friday.",
    createdAt: TODAY,
    relevance: 0.34,
  });

  const SCORED_AND_READ = storyNotification({
    id: "notification-scored-read",
    subject: "New conversation in 🚚Delivery",
    body: "Priya flagged the release checklist you wrote as out of date for the new deploy gate.",
    createdAt: TODAY,
    isRead: true,
    relevance: 0.51,
  });
</script>

<Story name="Without the marker">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={UNSCORED} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Touches your work">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={SCORED} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Touches your work at the threshold">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={AT_THRESHOLD} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Touches your work once read">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={SCORED_AND_READ} />
    </div>
  </NotificationItemPlayground>
</Story>
