<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import DocumentDialog from "./DocumentDialog.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/DocumentDialog",
    component: DocumentDialog,
    tags: ["autodocs"],
  });

  const PLACEHOLDER_LINES = Array.makeBy(24, (index) => index);
</script>

<script lang="ts">
  let open = $state(true);
</script>

<Story name="Empty" asChild>
  <button type="button" class="rounded-md border px-3 py-1.5 text-sm" onclick={() => (open = true)}>
    Open document
  </button>
  <DocumentDialog
    {open}
    fileName="Quarterly planning notes with a deliberately long file name.docx"
    openUrl="https://example.com/quarterly-planning-notes.docx"
    onclose={() => (open = false)}
  >
    <div class="mx-auto flex max-w-2xl flex-col gap-3 p-8">
      {#each PLACEHOLDER_LINES as index (index)}
        <div class="h-4 rounded bg-muted" style:width="{60 + ((index * 37) % 40)}%"></div>
      {/each}
    </div>
  </DocumentDialog>
</Story>
