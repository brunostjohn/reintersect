<script module lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import Tiptap from "#svelte/editor/Tiptap.svelte";

  const sampleContent: JSONContent = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Bubble menu playground" }],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Select this sentence to test headings, marks, links, and clear formatting.",
          },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Click or select " },
          {
            type: "text",
            text: "this existing link",
            marks: [{ type: "link", attrs: { href: "https://reintersect.com", target: "_blank" } }],
          },
          { type: "text", text: " to test the link bubble menu." },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Try mixed selections that include both link and non-link text." },
        ],
      },
    ],
  };

  const { Story } = defineMeta({
    title: "Tiptap/Bubble Menus",
  });
</script>

<script lang="ts">
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";

  const tiptap = createTiptap({ type: "posts", content: sampleContent });
</script>

<Story name="Playground">
  <Tooltip.Provider delayDuration={700}>
    <div class="min-h-screen bg-background p-8 text-foreground">
      <div
        class="mx-auto flex min-h-[calc(100vh-4rem)] max-w-3xl flex-col rounded-xl border bg-card p-6 shadow-sm"
      >
        <div class="mb-6 space-y-2">
          <h1 class="font-semibold text-xl">Bubble menu playground</h1>
          <p class="text-muted-foreground text-sm">
            Select text to open the format bubble menu. Select only linked text to open the link
            menu.
          </p>
        </div>

        <div class="flex flex-1 rounded-lg border bg-background p-4">
          <Tiptap controller={tiptap} disableDragHandle class="min-h-full flex-1" />
        </div>
      </div>
    </div>
  </Tooltip.Provider>
</Story>
