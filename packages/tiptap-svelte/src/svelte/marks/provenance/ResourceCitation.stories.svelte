<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ResourceCitationStoryHarness from "./ResourceCitationStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Decisions/Resource Citation",
    component: ResourceCitationStoryHarness,
  });
</script>

<Story name="Loading" args={{ state: "loading" }} />
<Story name="Populated" args={{ state: "populated" }} />
<Story name="Rich quote with captured context" args={{ state: "rich-context" }} />
<Story name="Quote crosses a Markdown boundary" args={{ state: "partial-markdown" }} />
<Story name="Edited since the decision" args={{ state: "edited" }} />
<Story name="Bot comment" args={{ state: "bot-comment" }} />
<Story name="Linked to the post only" args={{ state: "post-linked" }} />
<Story name="Removed from the provider" args={{ state: "removed" }} />
<Story name="Missing live record" args={{ state: "missing" }} />
<Story name="Query error" args={{ state: "error" }} />

<Story name="Web page" args={{ state: "web" }} />
<Story name="Call transcript" args={{ state: "call" }} />
<Story name="Call transcript with unknown speaker" args={{ state: "call-unknown-speaker" }} />

<Story name="Wrapped citation" asChild>
  <div class="w-72">
    <ResourceCitationStoryHarness state="populated" />
  </div>
</Story>
