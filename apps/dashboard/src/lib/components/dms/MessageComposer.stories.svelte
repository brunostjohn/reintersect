<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MessageComposerPlayground from "./MessageComposerPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Message composer",
    component: MessageComposerPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Empty" />
<Story name="Populated" args={{ state: "populated" }} />
<Story name="Typing with reserved space" args={{ state: "typing" }} />
<Story name="Loading typing profiles" args={{ state: "loading" }} />
<Story name="Typing profile error preserves draft" args={{ state: "error" }} />

<Story name="Long draft with persistent scrollbar" args={{ state: "long" }} />
