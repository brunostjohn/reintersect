<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import SelectionToolbarStoryHarness from "./SelectionToolbarStoryHarness.svelte";
  import TextReactionStoryProviders from "./TextReactionStoryProviders.svelte";
  import { SHIP_REACTIONS } from "./textReactionStoryFixtures.ts";

  const { Story } = defineMeta({
    title: "Dashboard/Text reactions/Selection toolbar",
    parameters: {
      layout: "fullscreen",
      viewport: {
        options: {
          phone390: {
            name: "Phone 390 x 844",
            styles: { width: "390px", height: "844px" },
            type: "mobile",
          },
        },
      },
    },
  });
</script>

<Story
  name="Hidden without a selection"
  parameters={{
    docs: {
      description: {
        story: "Nothing is selected, so the toolbar stays hidden.",
      },
    },
  }}
>
  <TextReactionStoryProviders><SelectionToolbarStoryHarness /></TextReactionStoryProviders>
</Story>

<Story
  name="Visible over a selection"
  parameters={{
    docs: {
      description: {
        story: "A selection on whole words shows the toolbar above it, unchanged.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness selecting="onboarding checklist" />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Snaps to whole words"
  parameters={{
    docs: {
      description: {
        story:
          "The selection starts and ends mid-word; the preview underline covers the whole words the reaction will anchor to.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness selecting="boarding check" />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Joins an existing reaction"
  parameters={{
    docs: {
      description: {
        story:
          "The selection misses a character at the start and a word at the end of a reacted passage; the passage brightens and the toolbar says the reaction joins it.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness
      selecting="hip the new onboarding checklist on"
      reactions={SHIP_REACTIONS}
    />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Keeps a different range"
  parameters={{
    docs: {
      description: {
        story:
          "One word inside a reacted passage is a different range; the own preview shows and nothing offers to join.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness selecting="onboarding" reactions={SHIP_REACTIONS} />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Uses my selection"
  parameters={{
    docs: {
      description: {
        story:
          "The joining selection after choosing Use my selection; the own preview replaces the brightened passage.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness
      selecting="hip the new onboarding checklist on"
      reactions={SHIP_REACTIONS}
      useOwn
    />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Reaction picker open"
  parameters={{
    docs: {
      description: {
        story: "The reaction picker opens over the selection.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness selecting="onboarding checklist" picker />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Phone keeps the native menu"
  globals={{ viewport: { value: "phone390", isRotated: false } }}
  parameters={{
    docs: {
      description: {
        story: "Phones keep the native selection menu instead of the toolbar.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <SelectionToolbarStoryHarness selecting="onboarding checklist" />
  </TextReactionStoryProviders>
</Story>

<Story
  name="Read-only connected copy"
  parameters={{
    docs: {
      description: {
        story:
          "On a disconnected copy of a connected circle the toolbar keeps Copy and drops React and Reply.",
      },
    },
  }}
>
  <TextReactionStoryProviders>
    <CircleWritableStoryFrame writable={false}>
      <SelectionToolbarStoryHarness selecting="onboarding checklist" />
    </CircleWritableStoryFrame>
  </TextReactionStoryProviders>
</Story>
