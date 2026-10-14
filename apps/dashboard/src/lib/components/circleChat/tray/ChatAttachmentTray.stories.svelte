<script module lang="ts">
  import type { AttachmentTrayItem } from "$lib/components/circleChat/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatAttachmentTray from "./ChatAttachmentTray.svelte";
  import TrayMomentsPlayground from "./TrayMomentsPlayground.svelte";
  import TrayStoryProvider from "./TrayStoryProvider.svelte";
  import {
    TRAY_BROKEN_SINGLE,
    TRAY_DOC,
    TRAY_DOC_WITHOUT_EXCERPT,
    TRAY_EVERY_FILE,
    TRAY_FILE_PREVIEWS,
    TRAY_FILE_UNAVAILABLE,
    TRAY_FILES,
    TRAY_LOADING_ALBUM,
    TRAY_LOADING_SINGLE,
    TRAY_MIXED,
    TRAY_MIXED_LOADING,
    TRAY_MIXED_SIX_FILES,
    TRAY_MORE_PREVIEWS,
    TRAY_OVERFLOW,
    TRAY_PAIR,
    TRAY_PLAIN_FILES,
    TRAY_PORTRAIT_AND_FILES,
    TRAY_QUAD,
    TRAY_SINGLE_LANDSCAPE,
    TRAY_SINGLE_PORTRAIT,
    TRAY_TEXT_DOCS,
    TRAY_TRIO,
    TRAY_VIDEO,
    TRAY_VIDEO_PREPARING,
  } from "./trayStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Tray/Attachment tray",
    component: ChatAttachmentTray,
    parameters: { layout: "fullscreen" },
  });

  interface Example {
    readonly name: string;
    readonly items: ReadonlyArray<AttachmentTrayItem>;
  }

  const EVERY_KIND: ReadonlyArray<Example> = [
    { name: "One landscape photo", items: TRAY_SINGLE_LANDSCAPE },
    { name: "One portrait photo", items: TRAY_SINGLE_PORTRAIT },
    { name: "Two photos", items: TRAY_PAIR },
    { name: "Three photos", items: TRAY_TRIO },
    { name: "Four photos", items: TRAY_QUAD },
    { name: "Seven photos, +3", items: TRAY_OVERFLOW },
    { name: "Photos still loading show their blurhash", items: TRAY_LOADING_ALBUM },
    { name: "Photo that couldn't load", items: TRAY_BROKEN_SINGLE },
    { name: "Video", items: TRAY_VIDEO },
    { name: "Video still processing", items: TRAY_VIDEO_PREPARING },
    { name: "File previews and a plain file wrap in one row", items: TRAY_FILES },
    { name: "Long pasted text", items: TRAY_DOC },
    { name: "Pasted text, no preview yet", items: TRAY_DOC_WITHOUT_EXCERPT },
    { name: "Photos, a document and files", items: TRAY_MIXED },
    { name: "Empty renders nothing", items: [] },
  ];

  const LOADING: ReadonlyArray<Example> = [
    { name: "One photo", items: TRAY_LOADING_SINGLE },
    { name: "Three photos", items: TRAY_LOADING_ALBUM },
    { name: "Video still processing", items: TRAY_VIDEO_PREPARING },
  ];

  const FILES: ReadonlyArray<Example> = [
    { name: "Pasted text, a PDF, Word, Excel, PowerPoint and a zip", items: TRAY_EVERY_FILE },
    { name: "PDF, Word, Excel and PowerPoint previews", items: TRAY_FILE_PREVIEWS },
    { name: "Pages, OpenDocument text and spreadsheet previews", items: TRAY_MORE_PREVIEWS },
    { name: "Pasted text, Markdown and CSV show an excerpt", items: TRAY_TEXT_DOCS },
    { name: "Pasted text with no excerpt yet", items: TRAY_DOC_WITHOUT_EXCERPT },
    { name: "Files without a preview keep their type icon and tag", items: TRAY_PLAIN_FILES },
    { name: "A preview that couldn't load", items: TRAY_FILE_UNAVAILABLE },
  ];

  const ROUNDED: ReadonlyArray<Example> = [
    { name: "One landscape photo", items: TRAY_SINGLE_LANDSCAPE },
    { name: "One portrait photo", items: TRAY_SINGLE_PORTRAIT },
    { name: "One photo still loading", items: TRAY_LOADING_SINGLE },
  ];

  const DOCUMENT_WIDE: ReadonlyArray<Example> = [
    { name: "Photos, a document and files", items: TRAY_MIXED },
    { name: "Long pasted text", items: TRAY_DOC },
    { name: "Pasted text, no preview yet", items: TRAY_DOC_WITHOUT_EXCERPT },
  ];

  const MIXED: ReadonlyArray<Example> = [
    { name: "Photos, a document and files", items: TRAY_MIXED },
    { name: "Photos and six files", items: TRAY_MIXED_SIX_FILES },
    { name: "A portrait photo and two files", items: TRAY_PORTRAIT_AND_FILES },
    { name: "Files only", items: TRAY_FILES },
    { name: "Still loading, and a preview that couldn't load", items: TRAY_MIXED_LOADING },
  ];

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

{#snippet sheet(
  examples: ReadonlyArray<Example>,
  theme: "dark" | "light" | undefined,
  documents: "card" | "wide" = "card",
)}
  <TrayStoryProvider {theme} class="gap-8 px-4">
    {#each examples as example (example.name)}
      <section class="flex flex-col gap-2">
        <h3 class="text-xs font-medium text-muted-foreground">{example.name}</h3>
        <div class="pl-11">
          <ChatAttachmentTray items={example.items} {documents} />
        </div>
      </section>
    {/each}
  </TrayStoryProvider>
{/snippet}

<Story asChild name="Every kind">{@render sheet(EVERY_KIND, undefined)}</Story>

<Story asChild name="Every kind, dark">{@render sheet(EVERY_KIND, "dark")}</Story>

<Story asChild name="Every kind, light">{@render sheet(EVERY_KIND, "light")}</Story>

<Story asChild name="Every kind, phone" globals={PHONE}>{@render sheet(EVERY_KIND, "dark")}</Story>

<Story asChild name="Alternative, pasted text as a wide card, dark">
  {@render sheet(DOCUMENT_WIDE, "dark", "wide")}
</Story>

<Story asChild name="Alternative, pasted text as a wide card, light">
  {@render sheet(DOCUMENT_WIDE, "light", "wide")}
</Story>

<Story asChild name="Mixed tray, dark">{@render sheet(MIXED, "dark")}</Story>

<Story asChild name="Mixed tray, light">{@render sheet(MIXED, "light")}</Story>

<Story asChild name="Mixed tray, phone" globals={PHONE}>{@render sheet(MIXED, "dark")}</Story>

<Story asChild name="Blurhash while loading, dark">{@render sheet(LOADING, "dark")}</Story>

<Story asChild name="Blurhash while loading, light">{@render sheet(LOADING, "light")}</Story>

<Story asChild name="File cards, dark">{@render sheet(FILES, "dark")}</Story>

<Story asChild name="File cards, light">{@render sheet(FILES, "light")}</Story>

<Story asChild name="File cards, phone" globals={PHONE}>{@render sheet(FILES, "dark")}</Story>

<Story asChild name="Single photo stays rounded">{@render sheet(ROUNDED, "dark")}</Story>

<Story asChild name="Video moment reactions and replies, dark">
  <TrayMomentsPlayground theme="dark" />
</Story>

<Story asChild name="Video moment reactions and replies, light">
  <TrayMomentsPlayground theme="light" />
</Story>

<Story asChild name="Album overflow">
  <TrayStoryProvider theme="dark" class="px-4">
    <ChatAttachmentTray items={TRAY_OVERFLOW} />
  </TrayStoryProvider>
</Story>

<Story asChild name="Document card">
  <TrayStoryProvider theme="dark" class="px-4">
    <ChatAttachmentTray items={TRAY_DOC} />
  </TrayStoryProvider>
</Story>

<Story asChild name="Error, preview couldn't load">
  <TrayStoryProvider theme="dark" class="px-4">
    <ChatAttachmentTray items={TRAY_FILE_UNAVAILABLE} />
  </TrayStoryProvider>
</Story>
