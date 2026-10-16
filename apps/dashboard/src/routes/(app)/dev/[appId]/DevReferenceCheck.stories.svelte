<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DevReferenceCheck from "./DevReferenceCheck.svelte";
  import {
    STORY_DEV_MANIFEST,
    STORY_DEV_REFERENCE_FAILED,
    STORY_DEV_REFERENCE_MATCH,
    STORY_DEV_REFERENCE_RESOLVED,
    STORY_DEV_REFERENCE_UNMATCHED,
    STORY_DEV_REFERENCE_WITHHELD,
  } from "./devStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Developer apps/Playground references",
    component: DevReferenceCheck,
    parameters: { layout: "fullscreen" },
    args: { references: STORY_DEV_MANIFEST.references, match: STORY_DEV_REFERENCE_MATCH },
  });
</script>

{#snippet template(args: ComponentProps<typeof DevReferenceCheck>)}
  <main class="min-h-screen bg-background text-foreground">
    <div class="@container/playground mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6">
      <DevReferenceCheck {...args} />
    </div>
  </main>
{/snippet}

<Story name="Resolved with a custom block" args={{ result: STORY_DEV_REFERENCE_RESOLVED }} />

<Story name="Withheld by the app" args={{ result: STORY_DEV_REFERENCE_WITHHELD }} />

<Story name="The app didn't answer" args={{ result: STORY_DEV_REFERENCE_FAILED }} />

<Story
  name="No pattern claims the link"
  args={{ match: null, result: STORY_DEV_REFERENCE_UNMATCHED }}
/>
