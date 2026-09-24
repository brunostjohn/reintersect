<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NotificationGroup from "./NotificationGroup.svelte";
  import NotificationItem from "./NotificationItem.svelte";
  import NotificationItemPlayground, {
    storyNotification,
  } from "./NotificationItemPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Inbox",
    parameters: { layout: "fullscreen" },
  });

  const PAGE = "mx-auto flex w-full max-w-[704px] flex-col gap-6 p-4 sm:p-6 lg:gap-8 lg:p-8";
  const PHONE = "mx-auto flex w-[390px] flex-col gap-6 p-4";

  const DAY = 86_400_000;
  const TODAY = Date.now();
  const YESTERDAY = TODAY - DAY;

  const TODAY_LEADING = [
    storyNotification({
      id: "inbox-leading-design",
      subject: "New conversation in 🎛️Design systems",
      body: "Fabia wants the settings rewrite to land before the mobile shell, and asked who owns the memory cards.",
      createdAt: TODAY,
      relevance: 0.82,
    }),
    storyNotification({
      id: "inbox-leading-memory",
      subject: "New conversation in 🧠Agent memory",
      body: "Austin needs a decision on the entity index before Friday.",
      createdAt: TODAY - 3_600_000,
      relevance: 0.41,
    }),
  ];

  const TODAY_REST = [
    storyNotification({
      id: "inbox-rest-brand",
      subject: "New conversation in 🎨Brand",
      body: "Marta posted the revised wordmark and asked for a call before Thursday.",
      createdAt: TODAY - 7_200_000,
    }),
    storyNotification({
      id: "inbox-rest-read-scored",
      subject: "New conversation in 🚚Delivery",
      body: "Priya flagged the release checklist you wrote as out of date for the new deploy gate.",
      createdAt: TODAY - 10_800_000,
      isRead: true,
      relevance: 0.61,
    }),
  ];

  const YESTERDAY_LEADING = [
    storyNotification({
      id: "inbox-leading-billing",
      subject: "New conversation in 💸Billing",
      body: "Sam asked whether the trial extension you set up should apply to partner workspaces.",
      createdAt: YESTERDAY,
      relevance: 0.57,
    }),
  ];

  const YESTERDAY_REST = [
    storyNotification({
      id: "inbox-rest-ops",
      subject: "New conversation in 📦Ops",
      body: "Weekly infrastructure spend came in under budget for the third month.",
      createdAt: YESTERDAY - 3_600_000,
      relevance: 0.12,
    }),
  ];
</script>

{#snippet inbox()}
  <div>
    <NotificationGroup text="Today" />
    <div class="mt-3">
      {#each TODAY_LEADING as notification (notification.id)}
        <NotificationItem {notification} previousNotification={null} nextNotification={null} />
      {/each}
    </div>
    {#each TODAY_REST as notification, index (notification.id)}
      <NotificationItem
        {notification}
        previousNotification={TODAY_REST[index - 1] ?? TODAY_LEADING.at(-1)}
        nextNotification={TODAY_REST[index + 1] ?? YESTERDAY_LEADING[0]}
      />
    {/each}

    <NotificationGroup text="Yesterday" />
    <div class="mt-3">
      {#each YESTERDAY_LEADING as notification (notification.id)}
        <NotificationItem {notification} previousNotification={null} nextNotification={null} />
      {/each}
    </div>
    {#each YESTERDAY_REST as notification, index (notification.id)}
      <NotificationItem
        {notification}
        previousNotification={YESTERDAY_REST[index - 1] ?? YESTERDAY_LEADING.at(-1)}
        nextNotification={YESTERDAY_REST[index + 1]}
      />
    {/each}
  </div>
{/snippet}

<Story name="Leading rows at the top of their day">
  <NotificationItemPlayground>
    <div class={PAGE}>
      {@render inbox()}
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Leading rows on a phone">
  <NotificationItemPlayground>
    <div class={PHONE}>
      {@render inbox()}
    </div>
  </NotificationItemPlayground>
</Story>
