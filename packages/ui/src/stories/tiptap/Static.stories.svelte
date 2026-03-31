<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Tiptap } from "$lib/components/tiptap";

  const { Story } = defineMeta({
    title: "Tiptap/Static",
    component: Tiptap,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import MaybeStaticContent from "$lib/components/tiptap/MaybeStaticContent.svelte";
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

  let postsContent = $state<JSONContent | undefined>(samplePostContent);

  let forceEdit = $state(false);
</script>

<Story name="Default" asChild>
  <TooltipProvider>
    <div class="flex w-full max-w-6xl flex-row gap-4">
      <div class="flex-1 rounded-lg border p-4">
        <h3 class="mb-2 text-sm font-semibold text-muted-foreground">Tiptap Editor</h3>
        <div class="min-h-[200px]"><Tiptap type="posts" bind:json={postsContent} /></div>
      </div>
      <div class="flex-1 rounded-lg border p-4">
        {#if forceEdit}
          <h3 class="mb-2 text-sm font-semibold text-muted-foreground">Editable TipTap</h3>
        {:else}
          <h3 class="mb-2 text-sm font-semibold text-muted-foreground">
            Maybe Interactive Content
          </h3>
        {/if}
        <MaybeStaticContent
          bind:content={postsContent}
          type="posts"
          editable={forceEdit}
          config={{}}
        />
      </div>
      <div class="mt-4 flex justify-end">
        <button
          class="max-h-10 rounded-md bg-blue-500 px-4 py-2 text-white"
          type="button"
          onclick={() => (forceEdit = !forceEdit)}
        >
          Force Edit Mode
        </button>
      </div>
    </div>

    <div class="mt-6 rounded-lg border p-4">
      <h2 class="mb-3 text-lg font-semibold text-purple-600">JSON Output</h2>
      <pre class="overflow-auto rounded bg-muted p-4 text-xs"><code
          >{JSON.stringify(postsContent, null, 2)}</code
        ></pre>
    </div>
  </TooltipProvider>
</Story>
