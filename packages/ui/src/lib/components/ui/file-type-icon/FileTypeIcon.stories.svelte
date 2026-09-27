<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FileTypeIcon from "./FileTypeIcon.svelte";
  import FileTypeTag from "./FileTypeTag.svelte";

  const { Story } = defineMeta({
    title: "UI/FileTypeIcon",
    component: FileTypeIcon,
    tags: ["autodocs"],
    args: { fileName: "Quarterly report.pdf", size: 24 },
  });

  const CATEGORY_FILES = [
    "Report.pdf",
    "Essay.docx",
    "Notes.txt",
    "Budget.xlsx",
    "Roadmap.pptx",
    "Photo.png",
    "Clip.mp4",
    "Memo.mp3",
    "Display.otf",
    "Assets.zip",
    "server.ts",
    "config.json",
    "Poster.psd",
    "Novel.epub",
    "Installer.dmg",
    "app.sqlite",
    "Standup.ics",
    "Ada.vcf",
    "Thread.eml",
    "Chair.glb",
    "archive.backup",
  ];

  const EDGE_CASES = ["archive.backup", "photo.jfif", "report", "Dockerfile"];

  const SIZES = [16, 20, 24, 32];
</script>

{#snippet grid()}
  <div class="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-x-6 gap-y-3">
    {#each CATEGORY_FILES as fileName (fileName)}
      <div class="flex min-w-0 items-center gap-2">
        {#each SIZES as size (size)}
          <FileTypeIcon {fileName} {size} />
        {/each}
        <span class="flex min-w-0 items-center text-[13px]">
          <span class="truncate">{fileName}</span>
          <FileTypeTag {fileName} class="ml-1.5" />
        </span>
      </div>
    {/each}
  </div>
{/snippet}

<Story name="Playground" />

<Story name="Every category">
  <div class="flex flex-col gap-4">
    <div class="bg-background text-foreground rounded-lg p-4">{@render grid()}</div>
    <div class="dark bg-background text-foreground rounded-lg p-4">{@render grid()}</div>
  </div>
</Story>

<Story name="Unknown and missing extensions">
  <div class="flex flex-col gap-3">
    {#each EDGE_CASES as fileName (fileName)}
      <div class="flex items-center gap-2">
        {#each SIZES as size (size)}
          <FileTypeIcon {fileName} {size} />
        {/each}
        <span class="flex min-w-0 items-center text-[13px]">
          <span class="truncate">{fileName}</span>
          <FileTypeTag {fileName} class="ml-1.5" />
        </span>
      </div>
    {/each}
  </div>
</Story>
