<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Tiptap } from "$lib/components/tiptap";

  const { Story } = defineMeta({
    title: "Tiptap/Posts",
    component: Tiptap,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { TooltipProvider } from "$lib/components/ui/tooltip";

  const samplePostContent: JSONContent = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 1 },
        content: [{ type: "text", text: "Welcome to the Post Editor" }],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "This is a rich text editor for creating posts. You can use ",
          },
          { type: "text", marks: [{ type: "bold" }], text: "formatting" },
          { type: "text", text: ", " },
          { type: "text", marks: [{ type: "italic" }], text: "styles" },
          { type: "text", text: ", and more!" },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Press " },
          { type: "text", marks: [{ type: "code" }], text: "/" },
          { type: "text", text: " to see available commands." },
        ],
      },
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Features" }],
      },
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Rich text formatting" }],
              },
            ],
          },
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Code blocks with syntax highlighting" }],
              },
            ],
          },
          {
            type: "listItem",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "Drag and drop blocks" }],
              },
            ],
          },
        ],
      },
      {
        type: "codeBlock",
        attrs: { language: "typescript" },
        content: [
          {
            type: "text",
            text: "// Example code block\nconst example = 'Hello, World!';\nconsole.log(example);",
          },
        ],
      },
      {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "This is a blockquote. Use it to highlight important information.",
              },
            ],
          },
        ],
      },
    ],
  };

  let postsContent = $state<JSONContent | null>(samplePostContent);
</script>

<Story name="Default" asChild>
  <TooltipProvider>
    <div class="flex w-full max-w-6xl flex-row gap-4">
      <div class="flex-1 rounded-lg border p-4">
        <h3 class="mb-2 text-sm font-semibold text-muted-foreground">Editable</h3>
        <div class="min-h-[200px]">
          <Tiptap type="posts" bind:json={postsContent} />
        </div>
      </div>
      <div class="flex-1 rounded-lg border bg-muted/30 p-4">
        <h3 class="mb-2 text-sm font-semibold text-muted-foreground">Read Only (synced)</h3>
        <div class="min-h-[200px]">
          <Tiptap type="posts" json={postsContent} editable={false} />
        </div>
      </div>
    </div>
  </TooltipProvider>
</Story>

<Story name="Autofocus" asChild>
  <TooltipProvider>
    <div class="w-full max-w-3xl rounded-lg border p-4">
      <div class="min-h-[200px]">
        <Tiptap type="posts" autofocus placeholder="This editor is auto-focused..." />
      </div>
    </div>
  </TooltipProvider>
</Story>

<Story name="Without Drag Handle" asChild>
  <TooltipProvider>
    <div class="w-full max-w-3xl rounded-lg border p-4">
      <div class="min-h-[200px]">
        <Tiptap type="posts" json={samplePostContent} disableDragHandle />
      </div>
    </div>
  </TooltipProvider>
</Story>

<Story name="Without Bubble Menu" asChild>
  <TooltipProvider>
    <div class="w-full max-w-3xl rounded-lg border p-4">
      <div class="min-h-[200px]">
        <Tiptap type="posts" json={samplePostContent} disableBubbleMenu />
      </div>
    </div>
  </TooltipProvider>
</Story>

<style>
  :global(.ProseMirror) {
    outline: none;
    min-height: 100px;
    padding: 0.5rem;
  }

  :global(.ProseMirror p.is-editor-empty:first-child::before) {
    content: attr(data-placeholder);
    float: left;
    color: #adb5bd;
    pointer-events: none;
    height: 0;
  }

  :global(.tiptapEditor) {
    min-height: 100px;
    display: block;
  }

  :global(.tiptapEditor .ProseMirror) {
    min-height: 100px;
    display: block;
  }
</style>
