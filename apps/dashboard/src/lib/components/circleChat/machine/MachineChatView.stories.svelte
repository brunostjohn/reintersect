<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MachineChatViewPlayground from "./MachineChatViewPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/In the chat",
    component: MachineChatViewPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Loop strip, nudge and a proactive message, dark" args={{ theme: "dark" }} />

<Story name="Loop strip, nudge and a proactive message, light" args={{ theme: "light" }} />

<Story
  name="Loop strip, nudge and a proactive message, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
/>
