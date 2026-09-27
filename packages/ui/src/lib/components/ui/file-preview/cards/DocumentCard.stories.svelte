<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FilePreviewStoryFrame from "#lib/components/ui/file-preview/stories/FilePreviewStoryFrame.svelte";
  import DocumentCard from "./DocumentCard.svelte";

  const { Story } = defineMeta({
    title: "FilePreview/DocumentCard",
    component: DocumentCard,
    tags: ["autodocs"],
  });

  const SNAPSHOT_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="828"><rect width="640" height="828" fill="#fff"/><rect x="60" y="70" width="380" height="28" fill="#1e293b"/><rect x="60" y="130" width="520" height="12" fill="#cbd5e1"/><rect x="60" y="156" width="480" height="12" fill="#cbd5e1"/><rect x="60" y="182" width="500" height="12" fill="#cbd5e1"/></svg>',
  )}`;

  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";

  const MIB = 1024 * 1024;
</script>

{#snippet snapshot()}
  <img src={SNAPSHOT_SRC} alt="" class="size-full object-cover object-top">
{/snippet}

{#snippet slide()}
  <div class="bg-background grid aspect-video w-full place-items-center text-sm font-medium">
    Q3 review
  </div>
{/snippet}

{#snippet empty()}
  <div class="size-full"></div>
{/snippet}

<Story name="Loading" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocumentCard
        fileName="Quarterly report.pdf"
        kindLabel="PDF"
        size={482_133}
        state="loading"
        interactive
        snapshot={empty}
        blurhash={BLURHASH}
        onopen={() => undefined}
        onpreview={() => undefined}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Ready" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocumentCard
        fileName="Quarterly report.pdf"
        kindLabel="PDF"
        size={482_133}
        pageCount={12}
        state="ready"
        interactive
        {snapshot}
        onopen={() => undefined}
        onpreview={() => undefined}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="TooLarge" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocumentCard
        fileName="Scanned archive.pdf"
        kindLabel="PDF"
        size={50 * MIB}
        state="too-large"
        interactive
        snapshot={empty}
        onopen={() => undefined}
        onpreview={() => undefined}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Failed" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocumentCard
        fileName="Corrupted.pdf"
        kindLabel="PDF"
        size={10_240}
        state="failed"
        interactive
        snapshot={empty}
        onopen={() => undefined}
        onpreview={() => undefined}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="Static" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocumentCard
        fileName="Quarterly report.pdf"
        kindLabel="PDF"
        size={482_133}
        pageCount={12}
        state="ready"
        interactive={false}
        {snapshot}
        onopen={() => undefined}
        onpreview={() => undefined}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>

<Story name="ContentSized" asChild>
  <FilePreviewStoryFrame>
    {#snippet children()}
      <DocumentCard
        fileName="Quarterly review.pptx"
        kindLabel="Presentation"
        size={482_133}
        pageCount={8}
        state="ready"
        interactive
        sizing="content"
        snapshot={slide}
        onopen={() => undefined}
        onpreview={() => undefined}
      />
    {/snippet}
  </FilePreviewStoryFrame>
</Story>
