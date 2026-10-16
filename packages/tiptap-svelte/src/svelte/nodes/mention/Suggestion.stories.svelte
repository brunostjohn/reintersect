<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import SuggestionStoryHarness from "./SuggestionStoryHarness.svelte";
  import {
    MENTION_DEFAULT_CIRCLES_LIMIT,
    MENTION_DEFAULT_PEOPLE_LIMIT,
  } from "./suggestionState.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Mention Suggestions",
    component: SuggestionStoryHarness,
  });

  const pickReina = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const item = await within(canvasElement).findByText("Reina Okafor");

    await userEvent.click(item);
    await waitFor(() =>
      expect(item.closest("[data-mention-id]")?.getAttribute("aria-busy")).toBe("true"),
    );
  };
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
<Story name="Pinned first" args={{ mode: "pinned" }} />
<Story
  name="Crowded workspace, capped defaults"
  args={{ mode: "crowded" }}
  play={async ({ canvasElement }) => {
    const list = await within(canvasElement).findByTestId("mention-suggestion-list");

    await waitFor(() => {
      expect(list.querySelectorAll('[data-mention-type="person"]')).toHaveLength(MENTION_DEFAULT_PEOPLE_LIMIT);
      expect(list.querySelectorAll('[data-mention-type="circle"]')).toHaveLength(MENTION_DEFAULT_CIRCLES_LIMIT);
    });
  }}
/>
<Story name="Crowded workspace, typed" args={{ mode: "crowdedTyped" }} />
<Story name="Pinned filtered by rei" args={{ mode: "pinnedFiltered" }} />
<Story name="Pinned without a model" args={{ mode: "pinnedNoModel" }} />
<Story name="Pinned apps" args={{ mode: "pinnedApps" }} />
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
<Story name="Held while the pick resolves" args={{ mode: "resolving" }} play={pickReina} />
<Story name="Pick resolves after a moment" args={{ mode: "resolvesLater" }} play={pickReina} />
