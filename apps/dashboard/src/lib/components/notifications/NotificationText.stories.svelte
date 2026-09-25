<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NotificationItemPlayground from "./NotificationItemPlayground.svelte";
  import NotificationText from "./NotificationText.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Notification text",
    component: NotificationText,
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto flex w-full max-w-[560px] flex-col gap-4 px-4 py-10 sm:px-10";

  const SUBJECT_CLASS = "line-clamp-1 text-base font-semibold xl:text-lg";

  const BODY_CLASS = "line-clamp-2 max-w-screen-md text-xs text-muted-foreground xl:text-sm";

  const RICH_BODY = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "mention", attrs: { id: "member-priya", text: "Priya", itemType: "person" } },
          { type: "text", text: " shipped the settings rewrite " },
          { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
          { type: "text", text: " and retired " },
          { type: "customEmoji", attrs: { id: "emoji-removed", name: "old-logo" } },
        ],
      },
    ],
  };

  const JUMBO_SUBJECT = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "customEmoji", attrs: { id: "emoji-2", name: "party-parrot" } }],
      },
    ],
  };
</script>

<Story name="Rich body">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationText
        plain="Priya shipped the settings rewrite :shipit: and retired :old-logo:"
        rich={RICH_BODY}
        type="comments"
        memoKey="story:rich-body"
        class={BODY_CLASS}
      />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Lone custom emoji stays inline">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationText
        plain=":party-parrot:"
        rich={JUMBO_SUBJECT}
        type="title"
        memoKey="story:jumbo-subject"
        class={SUBJECT_CLASS}
      />
      <NotificationText
        plain="A plain subject for comparison"
        rich={null}
        type="title"
        memoKey="story:plain-subject"
        class={SUBJECT_CLASS}
      />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Plain shortcodes">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationText
        plain="Known :shipit: renders, unknown :no-such-emoji: stays as typed"
        rich={null}
        type="comments"
        memoKey="story:plain-shortcodes"
        class={BODY_CLASS}
      />
    </div>
  </NotificationItemPlayground>
</Story>

<Story name="Without a custom emoji adapter">
  <div class={FRAME}>
    <NotificationText
      plain="Every shortcode stays as text :shipit:"
      rich={null}
      type="comments"
      memoKey="story:no-adapter"
      class={BODY_CLASS}
    />
  </div>
</Story>

<Story name="Empty text">
  <NotificationItemPlayground>
    <div class={FRAME}>
      <NotificationText
        plain=""
        rich={null}
        type="title"
        memoKey="story:empty"
        class={SUBJECT_CLASS}
      />
    </div>
  </NotificationItemPlayground>
</Story>
