<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Tiptap } from "$lib/components/tiptap";
  import "$lib/components/tiptap/tiptap.css";

  const { Story } = defineMeta({
    title: "Tiptap/Messages",
    component: Tiptap,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { TooltipProvider } from "$lib/components/ui/tooltip";

  const sampleMessageContent: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Hey! 👋 This is a message editor. " },
          { type: "text", marks: [{ type: "bold" }], text: "It's simpler" },
          { type: "text", text: " than the post editor but still powerful." },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "You can add " },
          {
            type: "text",
            marks: [{ type: "link", attrs: { href: "https://example.com" } }],
            text: "links",
          },
          { type: "text", text: " and use emojis! 🎉" },
        ],
      },
      {
        type: "codeBlock",
        attrs: { language: "javascript" },
        content: [
          {
            type: "text",
            text: "// Messages editor also supports code blocks\nconst message = 'Hello!';\n",
          },
        ],
      },
    ],
  };

  let messagesContent = $state<JSONContent | null>(sampleMessageContent);
</script>

<Story name="Default" asChild>
  <TooltipProvider>
    <div class="flex w-full max-w-6xl flex-row gap-4">
      <div class="flex-1 rounded-lg border p-4">
        <h3 class="mb-2 text-sm font-semibold text-muted-foreground">Editable</h3>
        <div class="min-h-[200px]">
          <Tiptap type="messages" bind:json={messagesContent} />
        </div>
      </div>
      <div class="flex-1 rounded-lg border bg-muted/30 p-4">
        <h3 class="mb-2 text-sm font-semibold text-muted-foreground">Read Only (synced)</h3>
        <div class="min-h-[200px]">
          <Tiptap type="messages" json={messagesContent} editable={false} />
        </div>
      </div>
    </div>
  </TooltipProvider>
</Story>
