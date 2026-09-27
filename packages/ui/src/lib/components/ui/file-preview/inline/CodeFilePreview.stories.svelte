<script lang="ts" module>
  import type { FilePreviewFile } from "#lib/components/ui/file-preview/types.js";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import CodeFilePreview from "./CodeFilePreview.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/CodeFilePreview",
    component: CodeFilePreview,
    tags: ["autodocs"],
  });

  const fixtureFile = (fixture: (typeof FILE_PREVIEW_FIXTURES)["ts"]): FilePreviewFile => ({
    id: `story-${fixture.fileName}`,
    fileName: fixture.fileName,
    mimeType: fixture.mimeType,
    size: fixture.size,
    urls: { inline: fixture.url, content: "direct" },
  });

  const largeText = Array.from(
    { length: 9000 },
    (_, index) => `export const line${index} = "${"x".repeat(48)}";`,
  ).join("\n");

  const truncatedFile: FilePreviewFile = {
    id: "story-truncated",
    fileName: "generated.ts",
    mimeType: "application/typescript",
    size: largeText.length,
    urls: {
      inline: `data:text/plain;charset=utf-8,${encodeURIComponent(largeText)}`,
      content: "direct",
    },
  };

  const tooLargeFile: FilePreviewFile = {
    ...truncatedFile,
    id: "story-too-large",
    fileName: "a-very-long-generated-bundle-name-that-truncates.min.js",
    mimeType: "text/javascript",
    size: 3 * 1024 * 1024,
  };

  const smallText = 'export const greeting = "hello";\n\nexport const answer = 42;\n';

  const partialPreviewFile: FilePreviewFile = {
    ...truncatedFile,
    id: "story-preview-partial",
    fileName: "generated-with-preview.ts",
    textPreview: { text: largeText.split("\n").slice(0, 60).join("\n"), complete: false },
  };

  const completePreviewFile: FilePreviewFile = {
    id: "story-preview-complete",
    fileName: "greeting.ts",
    mimeType: "application/typescript",
    size: new TextEncoder().encode(smallText).length,
    urls: { inline: "https://preview.invalid/never-fetched.ts", content: "direct" },
    textPreview: { text: smallText, complete: true },
  };

  const unreachableFile: FilePreviewFile = {
    id: "story-unreachable",
    fileName: "missing.ts",
    mimeType: "application/typescript",
    size: 932,
    urls: { inline: "https://preview.invalid/missing.ts", content: "direct" },
  };
</script>

<Story name="Ts" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview
        file={fixtureFile(FILE_PREVIEW_FIXTURES.ts)}
        source="read_only"
        live
        {code}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Markdown" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview
        file={fixtureFile(FILE_PREVIEW_FIXTURES.md)}
        source="read_only"
        live
        {code}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Truncated" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview file={truncatedFile} source="read_only" live {code} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Sniffed" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview
        file={fixtureFile(FILE_PREVIEW_FIXTURES.cfg)}
        source="read_only"
        live
        {code}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Placeholder" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview
        file={fixtureFile(FILE_PREVIEW_FIXTURES.ts)}
        source="read_only"
        live={false}
        {code}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="TooLarge" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview file={tooLargeFile} source="read_only" live {code} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Failed" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview file={unreachableFile} source="read_only" live {code} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Preview" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <div class="flex flex-col gap-4">
        <CodeFilePreview file={partialPreviewFile} source="read_only" live {code} />
        <CodeFilePreview file={completePreviewFile} source="read_only" live {code} />
      </div>
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="PreviewStatic" asChild>
  <FilePreviewStoryFrame>
    {#snippet children({ code })}
      <CodeFilePreview file={partialPreviewFile} source="read_only" live={false} {code} />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
