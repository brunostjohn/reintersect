<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Effect } from "effect";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import { AUTO_LOAD_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
  import { loadBytes } from "#lib/components/ui/file-preview/loaders/byteCache.js";
  import DocxDocument from "./DocxDocument.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/DocxDocument",
    component: DocxDocument,
    tags: ["autodocs"],
  });
</script>

<script lang="ts">
  let fixtureBytes = $state.raw<Uint8Array>();

  $effect(() =>
    Effect.runCallback(
      loadBytes(
        { inline: FILE_PREVIEW_FIXTURES.docx.url, content: "direct" },
        { maxBytes: AUTO_LOAD_MAX_BYTES },
      ).pipe(
        Effect.tap(({ bytes }) =>
          Effect.sync(() => {
            fixtureBytes = bytes;
          }),
        ),
        Effect.ignore,
      ),
    ),
  );
</script>

<Story name="Fixture" asChild>
  <div class="h-[40rem] w-full overflow-auto border">
    {#if fixtureBytes}
      <DocxDocument bytes={fixtureBytes} onfailure={() => undefined} />
    {/if}
  </div>
</Story>

<Story name="No page size in a narrow reader" asChild>
  <div class="h-[40rem] w-96 overflow-auto border">
    {#if fixtureBytes}
      <DocxDocument bytes={fixtureBytes} onfailure={() => undefined} />
    {/if}
  </div>
</Story>

<Story name="Page" asChild>
  <div class="h-[40rem] w-full overflow-auto border">
    {#if fixtureBytes}
      <DocxDocument bytes={fixtureBytes} onfailure={() => undefined} variant="page" />
    {/if}
  </div>
</Story>
