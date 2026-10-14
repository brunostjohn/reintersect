<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatTypingSlotPlayground from "./ChatTypingSlotPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Typing slot",
    component: ChatTypingSlotPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Someone is typing, dark" args={{ typers: "one", theme: "dark" }} />

<Story name="Someone is typing, light" args={{ typers: "one", theme: "light" }} />

<Story name="Several people typing" args={{ typers: "several", theme: "dark" }} />

<Story name="Reintersect is typing" args={{ typers: "agent", theme: "dark" }} />

<Story
  name="Profiles still loading"
  args={{ typers: "agentAndOne", profiles: "loading", theme: "dark" }}
/>

<Story
  name="Profiles failed to load"
  args={{ typers: "agentAndOne", profiles: "error", theme: "dark" }}
/>

<Story name="Nobody typing keeps the space" args={{ typers: "none", theme: "dark" }} />

<Story name="Phone" args={{ typers: "several", theme: "dark" }} globals={PHONE} />
