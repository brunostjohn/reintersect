<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import LinkPopoverBlockStoryHarness from "./LinkPopoverBlockStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Links/Link bubble",
    component: LinkPopoverBlockStoryHarness,
  });
</script>

<Story name="Web page link" args={{ url: "https://example.com/articles/links" }} />
<Story name="Linear issue link" args={{ url: "https://linear.app/acme/issue/REI-123" }} />
<Story name="Link that stays a link" args={{ url: "mailto:ada@example.com" }} />
<Story
  name="Without an editor range"
  args={{ url: "https://example.com/articles/links", switchable: false }}
/>
<Story name="Empty" args={{ url: "" }} />
