<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RecapChatPlayground from "./RecapChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap chat",
    component: RecapChatPlayground,
    parameters: { layout: "centered" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="Member, reactions read only" />

<Story name="Member on a phone" globals={PHONE} />

<Story name="Permalink ring, no fill" args={{ target: "chat-2" }} />

<Story
  name="Permalink ring, light mode"
  args={{ target: "chat-2" }}
  parameters={{ darkMode: { current: "light" } }}
/>
