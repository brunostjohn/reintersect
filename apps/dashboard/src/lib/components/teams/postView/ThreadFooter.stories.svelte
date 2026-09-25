<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ThreadFooterStoryHost, {
    type ThreadFooterStoryMode,
  } from "./ThreadFooterStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Thread footer",
    component: ThreadFooterStoryHost,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet context(label: string)}
  <span>{label}</span>
{/snippet}

{#snippet footerStory(mode: ThreadFooterStoryMode, label: string)}
  <ThreadFooterStoryHost {mode}> {@render context(label)} </ThreadFooterStoryHost>
{/snippet}

<Story name="Empty">{@render footerStory("empty", "No one is typing in this thread")}</Story>

<Story name="Populated typing">
  {@render footerStory("typing", "Riley is typing in this thread")}
</Story>

<Story name="Selected floating thread">
  {@render footerStory("floating", "The floating composer owns this thread, so typing is suppressed")}
</Story>

<Story name="People loading">
  {@render footerStory("loading", "Typing activity is waiting for the people query")}
</Story>

<Story name="People unavailable">
  {@render footerStory("unavailable", "Typing activity is unavailable while people are offline")}
</Story>
