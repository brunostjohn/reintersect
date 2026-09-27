<script lang="ts" module>
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FILE_PREVIEW_FIXTURES } from "#lib/components/ui/file-preview/fixtures/index.js";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import FilePreview from "./FilePreview.svelte";

  const { Story } = defineMeta({
    title: "UI/File preview",
    component: FilePreview,
    tags: ["autodocs"],
  });

  type PreviewProps = Omit<ComponentProps<typeof FilePreview>, "gallery" | "code">;

  const MIB = 1024 * 1024;

  const previewFor = (
    name: keyof typeof FILE_PREVIEW_FIXTURES,
    overrides: Partial<PreviewProps> = {},
  ): PreviewProps => {
    const fixture = FILE_PREVIEW_FIXTURES[name];

    return {
      id: `story-file-preview-${name}`,
      fileName: fixture.fileName,
      mimeType: fixture.mimeType,
      size: fixture.size,
      urls: { inline: fixture.url, content: "direct" },
      source: "read_only",
      ...overrides,
    };
  };

  const pdfVariant = (variant: string, overrides: Partial<PreviewProps>) =>
    previewFor("pdf", {
      id: `story-file-preview-pdf-${variant}`,
      urls: { inline: `${FILE_PREVIEW_FIXTURES.pdf.url}?${variant}`, content: "direct" },
      ...overrides,
    });
</script>

{#snippet frame(props: PreviewProps)}
  <FilePreviewStoryFrame>
    {#snippet children({ gallery, code })}
      <FilePreview {...props} {gallery} {code} />
    {/snippet}
  </FilePreviewStoryFrame>
{/snippet}

<Story name="Pdf" asChild>{@render frame(previewFor("pdf"))}</Story>

<Story name="Iwork" asChild>{@render frame(previewFor("pages"))}</Story>

<Story name="Pptx" asChild>{@render frame(previewFor("pptx"))}</Story>

<Story name="Xlsx" asChild>{@render frame(previewFor("xlsx"))}</Story>

<Story name="Csv" asChild>{@render frame(previewFor("csv"))}</Story>

<Story name="Ods" asChild>{@render frame(previewFor("ods"))}</Story>

<Story name="Docx" asChild>{@render frame(previewFor("docx"))}</Story>

<Story name="Odt" asChild>{@render frame(previewFor("odt"))}</Story>

<Story name="Audio" asChild>{@render frame(previewFor("mp3"))}</Story>

<Story name="Font" asChild>{@render frame(previewFor("woff2"))}</Story>

<Story name="Code" asChild>{@render frame(previewFor("ts"))}</Story>

<Story name="Markdown" asChild>{@render frame(previewFor("md"))}</Story>

<Story name="SniffedText" asChild>
  {@render frame(previewFor("cfg", { fileName: "sample-unknown-text", mimeType: "" }))}
</Story>

<Story name="Other" asChild>{@render frame(previewFor("bin"))}</Story>

<Story name="Static" asChild>{@render frame(pdfVariant("static", { live: false }))}</Story>

<Story name="TooLarge" asChild>{@render frame(pdfVariant("too-large", { size: 50 * MIB }))}</Story>

<Story name="Unavailable" asChild>{@render frame(previewFor("pdf", { available: false }))}</Story>
