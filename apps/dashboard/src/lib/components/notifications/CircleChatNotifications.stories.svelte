<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleChatNotificationsPlayground from "./CircleChatNotificationsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Circle chat",
    component: CircleChatNotificationsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Mention in the chat, light" args={{ scenario: "mention", theme: "light" }} />

<Story name="Mention in the chat, dark" args={{ scenario: "mention", theme: "dark" }} />

<Story
  name="Mention in the chat, phone"
  args={{ scenario: "mention", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Inline reply, light" args={{ scenario: "inlineReply", theme: "light" }} />

<Story name="Inline reply, dark" args={{ scenario: "inlineReply", theme: "dark" }} />

<Story
  name="Inline reply, phone"
  args={{ scenario: "inlineReply", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Waiting on you, light" args={{ scenario: "waiting", theme: "light" }} />

<Story name="Waiting on you, dark" args={{ scenario: "waiting", theme: "dark" }} />

<Story name="Waiting on you, phone" args={{ scenario: "waiting", theme: "dark" }} globals={PHONE} />

<Story name="Loop digest, light" args={{ scenario: "loopDigest", theme: "light" }} />

<Story name="Loop digest, dark" args={{ scenario: "loopDigest", theme: "dark" }} />

<Story name="Loop digest, phone" args={{ scenario: "loopDigest", theme: "dark" }} globals={PHONE} />

<Story name="Inbox, light" args={{ scenario: "inbox", theme: "light" }} />

<Story name="Inbox, dark" args={{ scenario: "inbox", theme: "dark" }} />

<Story name="Inbox, phone" args={{ scenario: "inbox", theme: "dark" }} globals={PHONE} />

<Story name="Loading, light" args={{ scenario: "loading", theme: "light" }} />

<Story name="Loading, dark" args={{ scenario: "loading", theme: "dark" }} />
