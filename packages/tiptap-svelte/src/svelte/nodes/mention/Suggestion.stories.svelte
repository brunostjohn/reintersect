<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import SuggestionStoryHarness from "./SuggestionStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Mention Suggestions",
    component: SuggestionStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
<Story name="Pinned first" args={{ mode: "pinned" }} />
<Story name="Pinned filtered by rei" args={{ mode: "pinnedFiltered" }} />
<Story name="Pinned without a model" args={{ mode: "pinnedNoModel" }} />
<Story
  name="Typed conversion"
  args={{ mode: "typedConversion" }}
  play={async ({ canvasElement }) => {
    const editor = await within(canvasElement).findByRole("textbox");

    await userEvent.click(editor);
    await userEvent.type(editor, "@reintersect ");
    await waitFor(() => {
      expect(editor.querySelectorAll('a[data-mention-type="reintersect"]')).toHaveLength(1);
      expect(document.querySelector('[data-testid="mention-suggestion-list"]')).toBeNull();
    });
  }}
/>
