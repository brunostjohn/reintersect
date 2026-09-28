<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NotificationItem from "./NotificationItem.svelte";
  import NotificationItemPlayground, {
    storyNotification,
  } from "./NotificationItemPlayground.svelte";
  import NotificationItemSkeleton from "./NotificationItemSkeleton.svelte";
  import NotificationItemStoryFrame from "./NotificationItemStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Notification item",
    component: NotificationItem,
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

  const paragraph = (...content: ReadonlyArray<Record<string, unknown>>) => ({
    type: "doc",
    content: [{ type: "paragraph", content }],
  });

  const text = (value: string) => ({ type: "text", text: value });

  const customEmoji = (id: string, name: string) => ({ type: "customEmoji", attrs: { id, name } });

  const RICH_CUSTOM_EMOJI = storyNotification({
    id: "notification-rich-custom-emoji",
    subject: "New conversation in Launch :shipit:",
    body: "Marta reacted :party-parrot: to the release notes and asked for the changelog link.",
    richSubject: paragraph(text("New conversation in Launch "), customEmoji("emoji-1", "shipit")),
    richBody: paragraph(
      text("Marta reacted "),
      customEmoji("emoji-2", "party-parrot"),
      text(" to the release notes and asked for the changelog link."),
    ),
    createdAt: TODAY,
  });

  const REMOVED_CUSTOM_EMOJI = storyNotification({
    id: "notification-removed-custom-emoji",
    subject: "New reply in Brand",
    body: "Alex still signs off with :old-logo: even though the old mark was retired.",
    richBody: paragraph(
      text("Alex still signs off with "),
      customEmoji("emoji-removed", "old-logo"),
      text(" even though the old mark was retired."),
    ),
    createdAt: TODAY,
  });

  const MENTION = storyNotification({
    id: "notification-mention",
    subject: "Priya mentioned you in Delivery",
    body: "@Sam can you confirm the deploy gate before Friday? :pixel-perfect:",
    richBody: paragraph(
      { type: "mention", attrs: { id: "member-viewer", text: "Sam", itemType: "person" } },
      text(" can you confirm the deploy gate before Friday? "),
      customEmoji("emoji-3", "pixel-perfect"),
    ),
    createdAt: TODAY,
  });

  const PLAIN_SHORTCODE = storyNotification({
    id: "notification-plain-shortcode",
    subject: "New conversation in Launch :shipit:",
    body: "Typed shortcodes render when the name is known :shipit: and stay as text when it is not :no-such-emoji:",
    createdAt: TODAY,
  });
</script>

<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";

  type StoryNotification = ComponentProps<typeof NotificationItem>["notification"];

  const APP_AVATAR =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23111827'/%3E%3Ccircle cx='20' cy='20' r='9' fill='%23f9fafb'/%3E%3C/svg%3E";

  const BASE = {
    memberId: "member-story",
    notificationType: "app-stream-activity",
    isRead: false,
    isArchived: false,
    isSnoozed: false,
    snoozedUntil: null,
    deliveredAt: [],
    createdAt: 1_758_000_000_000,
    updatedAt: 1_758_000_000_000,
    readAt: null,
    firstSeenAt: null,
    archivedAt: null,
    primaryActionLabel: null,
    primaryActionUrl: null,
    secondaryActionLabel: null,
    secondaryActionUrl: null,
    tags: [],
    deleteKeys: [],
    readKeys: [],
    activeEpisodeGroupId: null,
  };

  const appStreamData = (variant: "single" | "multiple", delivery: "digest" | "instant") => ({
    workflow: "app-stream-activity",
    workflowVariant: variant,
    delivery,
    browserTag: "app-stream-activity:stream-github",
    browserRenotify: false,
    circleId: "circle-story",
    appStreamId: "stream-github",
    appStreamName: "GitHub",
    firstActivityId: "activity-1",
    throughActivityId: "activity-4",
    conversationCount: variant === "single" ? 1 : 3,
    newConversationCount: 1,
    eventCount: 4,
    conversations: [{ postId: "post-1", title: "Deploy failed on main" }],
  });

  const SINGLE_WITH_AVATAR = {
    ...BASE,
    id: "notification-single-avatar",
    subject: "GitHub",
    body: "Deploy failed on main",
    avatar: APP_AVATAR,
    redirectUrl: "/circles/engineering/conversation/post-1",
    data: { ...appStreamData("single", "instant"), postId: "post-1" },
  } as unknown as StoryNotification;

  const SINGLE_GLYPH = {
    ...SINGLE_WITH_AVATAR,
    id: "notification-single-glyph",
    avatar: null,
  } as unknown as StoryNotification;

  const MULTIPLE_WITH_AVATAR = {
    ...BASE,
    id: "notification-multiple-avatar",
    subject: "GitHub",
    body: "3 conversations, 1 new",
    avatar: APP_AVATAR,
    redirectUrl: "/circles/engineering/app-streams?stream=stream-github",
    data: appStreamData("multiple", "digest"),
  } as unknown as StoryNotification;

  const MULTIPLE_GLYPH = {
    ...MULTIPLE_WITH_AVATAR,
    id: "notification-multiple-glyph",
    avatar: null,
  } as unknown as StoryNotification;

  const APP_REPLY = {
    ...BASE,
    id: "notification-app-reply",
    notificationType: "new-post-reply",
    subject: "Deploy failed on main",
    body: "Build 482 is green again",
    avatar: null,
    redirectUrl: "/circles/engineering/conversation/post-1",
    data: {
      workflow: "new-post-activity",
      replyAuthors: [{ id: "app-github", kind: "app", firstName: "GitHub", avatar: null }],
    },
  } as unknown as StoryNotification;

  const AGENT_AUTHOR = {
    id: CIRCLE_AGENT_ACTOR_ID,
    kind: "agent",
    firstName: m.common_labels_reintersect(),
  };

  const AGENT_REPLY = {
    ...BASE,
    id: "notification-agent-reply",
    notificationType: "new-post-reply",
    subject: `${m.common_labels_reintersect()} replied to "Launch checklist".`,
    body: "The deploy gate moved to Thursday, so the checklist needs one more owner.",
    avatar: null,
    redirectUrl: "/circles/engineering/conversation/post-1",
    data: {
      workflow: "new-post-activity",
      workflowVariant: "single",
      replyAuthors: [AGENT_AUTHOR],
    },
  } as unknown as StoryNotification;

  const AGENT_STACKED_REPLY = {
    ...AGENT_REPLY,
    id: "notification-agent-stacked-reply",
    subject: `${m.common_labels_reintersect()}, Ada and Grace replied to "Launch checklist".`,
    data: {
      workflow: "new-post-activity",
      workflowVariant: "multiple",
      replyAuthors: [
        AGENT_AUTHOR,
        { id: "member-ada", kind: "member", firstName: "Ada", avatar: null },
        { id: "member-grace", kind: "member", firstName: "Grace", avatar: null },
      ],
    },
  } as unknown as StoryNotification;
</script>

<Story asChild name="Loading">
  <NotificationItemStoryFrame>
    <NotificationItemSkeleton />
    <NotificationItemSkeleton />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="App stream single with avatar">
  <NotificationItemStoryFrame>
    <NotificationItem notification={SINGLE_WITH_AVATAR} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="App stream single without avatar">
  <NotificationItemStoryFrame>
    <NotificationItem notification={SINGLE_GLYPH} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="App stream multiple with avatar">
  <NotificationItemStoryFrame>
    <NotificationItem notification={MULTIPLE_WITH_AVATAR} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="App stream multiple without avatar">
  <NotificationItemStoryFrame>
    <NotificationItem notification={MULTIPLE_GLYPH} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="App reply author without avatar">
  <NotificationItemStoryFrame>
    <NotificationItem notification={APP_REPLY} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Agent reply author">
  <NotificationItemStoryFrame>
    <NotificationItem notification={AGENT_REPLY} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Agent stacked with two people">
  <NotificationItemStoryFrame>
    <NotificationItem notification={AGENT_STACKED_REPLY} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Without the marker">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={UNSCORED} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Touches your work">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={SCORED} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Touches your work at the threshold">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={AT_THRESHOLD} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Touches your work once read">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={SCORED_AND_READ} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Custom emoji in the subject and body">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={RICH_CUSTOM_EMOJI} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Removed custom emoji">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={REMOVED_CUSTOM_EMOJI} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Mention chip">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={MENTION} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Plain shortcode fallback">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={PLAIN_SHORTCODE} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Plain and rich rows share a height">
  <NotificationItemStoryFrame>
    <NotificationItemPlayground>
      <div class={FRAME}>
        <NotificationItem notification={UNSCORED} />
        <NotificationItem notification={RICH_CUSTOM_EMOJI} />
        <NotificationItem notification={MENTION} />
        <NotificationItem notification={PLAIN_SHORTCODE} />
      </div>
    </NotificationItemPlayground>
  </NotificationItemStoryFrame>
</Story>
