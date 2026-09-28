<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GlobalNotificationDisplay from "./GlobalNotificationDisplay.svelte";
  import NotificationItemStoryFrame from "./NotificationItemStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Notification toast",
    component: GlobalNotificationDisplay,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";

  type StoryNotification = ComponentProps<typeof GlobalNotificationDisplay>["notification"];

  const BASE = {
    memberId: "member-story",
    notificationType: "new-post-reply",
    richSubject: null,
    richBody: null,
    avatar: null,
    redirectUrl: null,
    relevance: null,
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

  const AGENT_AUTHOR = {
    id: CIRCLE_AGENT_ACTOR_ID,
    kind: "agent",
    firstName: m.common_labels_reintersect(),
  };

  interface ReplyNotificationOptions {
    id: string;
    subject: string;
    replyAuthors: readonly unknown[];
  }

  const replyNotification = ({ id, subject, replyAuthors }: ReplyNotificationOptions) =>
    ({
      ...BASE,
      id,
      subject,
      body: "The deploy gate moved to Thursday, so the checklist needs one more owner.",
      data: {
        workflow: "new-post-activity",
        workflowVariant: replyAuthors.length > 1 ? "multiple" : "single",
        replyAuthors,
      },
    }) as unknown as StoryNotification;

  const MEMBER_REPLY = replyNotification({
    id: "toast-member-reply",
    subject: 'Ada replied to "Launch checklist".',
    replyAuthors: [{ id: "member-ada", kind: "member", firstName: "Ada", avatar: null }],
  });

  const APP_REPLY = replyNotification({
    id: "toast-app-reply",
    subject: 'GitHub replied to "Launch checklist".',
    replyAuthors: [{ id: "app-github", kind: "app", firstName: "GitHub", avatar: null }],
  });

  const AGENT_REPLY = replyNotification({
    id: "toast-agent-reply",
    subject: `${m.common_labels_reintersect()} replied to "Launch checklist".`,
    replyAuthors: [AGENT_AUTHOR],
  });

  const AGENT_STACKED_REPLY = replyNotification({
    id: "toast-agent-stacked-reply",
    subject: `${m.common_labels_reintersect()}, Ada and Grace replied to "Launch checklist".`,
    replyAuthors: [
      AGENT_AUTHOR,
      { id: "member-ada", kind: "member", firstName: "Ada", avatar: null },
      { id: "member-grace", kind: "member", firstName: "Grace", avatar: null },
    ],
  });
</script>

<Story asChild name="Member reply author">
  <NotificationItemStoryFrame>
    <GlobalNotificationDisplay notification={MEMBER_REPLY} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="App reply author">
  <NotificationItemStoryFrame>
    <GlobalNotificationDisplay notification={APP_REPLY} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Agent reply author">
  <NotificationItemStoryFrame>
    <GlobalNotificationDisplay notification={AGENT_REPLY} />
  </NotificationItemStoryFrame>
</Story>

<Story asChild name="Agent stacked with two people">
  <NotificationItemStoryFrame>
    <GlobalNotificationDisplay notification={AGENT_STACKED_REPLY} />
  </NotificationItemStoryFrame>
</Story>
