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

<Story name="Custom emoji in the subject and body">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={RICH_CUSTOM_EMOJI} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Removed custom emoji">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={REMOVED_CUSTOM_EMOJI} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Mention chip">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={MENTION} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Plain shortcode fallback">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={PLAIN_SHORTCODE} />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Plain and rich rows share a height">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationItem notification={UNSCORED} />
      <NotificationItem notification={RICH_CUSTOM_EMOJI} />
      <NotificationItem notification={MENTION} />
      <NotificationItem notification={PLAIN_SHORTCODE} />
    </div>
  </NotificationItemPlayground>
</Story>
