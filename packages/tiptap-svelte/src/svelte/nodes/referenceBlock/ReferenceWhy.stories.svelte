<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { referenceContextRow } from "#svelte/nodes/externalReference/referenceContextFixtures.ts";
  import ReferenceWhy from "./ReferenceWhy.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Why it matters",
    component: ReferenceWhy,
  });
</script>

<Story name="Pending renders nothing" args={{ context: referenceContextRow("pending") }} />
<Story name="Skipped renders nothing" args={{ context: referenceContextRow("skipped") }} />
<Story name="Ready" args={{ context: referenceContextRow("ready") }} />
<Story
  name="Ready with a quote shows only the line"
  args={{
    context: referenceContextRow("ready", {
      quote: "A pasted link turns into a card with a title and an image.",
    }),
  }}
/>
