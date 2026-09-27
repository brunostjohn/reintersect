<script module lang="ts">
  import type { VideoPlayback } from "@reintersect/tiptap-svelte";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { FILE_PREVIEW_FIXTURES } from "@reintersect/ui/file-preview/fixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";
  import MessageAttachmentPreview from "./MessageAttachmentPreview.svelte";
  import MessageAttachments from "./MessageAttachments.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Message attachments",
    parameters: { layout: "centered" },
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><circle cx="96" cy="84" r="36" fill="#fde68a"/></svg>`;

  const PREVIEW_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PREVIEW_SVG)}`;

  type FixtureKey = keyof typeof FILE_PREVIEW_FIXTURES;

  const fixtureView = (
    key: FixtureKey,
    overrides: Partial<MessageAttachmentView> = {},
  ): MessageAttachmentView => ({
    fileUploadId: `story-file-${key}`,
    fileName: FILE_PREVIEW_FIXTURES[key].fileName,
    mimeType: FILE_PREVIEW_FIXTURES[key].mimeType,
    fileSize: FILE_PREVIEW_FIXTURES[key].size,
    downloadable: true,
    ...overrides,
  });

  const fileCard: MessageAttachmentView = {
    fileUploadId: "story-file-report",
    fileName: "quarterly-report.pdf",
    mimeType: "application/pdf",
    fileSize: 4 * 1024 * 1024,
    downloadable: true,
  };

  const pdfView = fixtureView("pdf", {
    pageCount: 2,
    width: 612,
    height: 792,
    blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  });

  const textView = fixtureView("ts");

  const audioView = fixtureView("mp3");

  const fontView = fixtureView("ttf");

  const spreadsheetView = fixtureView("xlsx");

  const docxView = fixtureView("docx");

  const pastedText: MessageAttachmentView = {
    fileUploadId: "story-file-pasted",
    fileName: "Pasted text 2026-09-27 10-04-12.txt",
    mimeType: "text/plain",
    fileSize: 18_400,
    downloadable: true,
  };

  const pendingFile = fixtureView("pdf", {
    fileUploadId: "story-file-pending-pdf",
    downloadable: false,
  });

  const pendingImage: MessageAttachmentView = {
    fileUploadId: "story-file-pending",
    fileName: "sunset.png",
    mimeType: "image/png",
    fileSize: 182_000,
    previewUrl: PREVIEW_URL,
    downloadable: false,
    width: 320,
    height: 200,
  };

  const unreachableImage: MessageAttachmentView = {
    fileUploadId: "story-file-unreachable",
    fileName: "whiteboard.jpg",
    mimeType: "image/jpeg",
    fileSize: 2_400_000,
    downloadable: true,
    width: 1600,
    height: 1200,
    blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  };

  const processingVideo: MessageAttachmentView = {
    fileUploadId: "story-file-video",
    fileName: "checkout-walkthrough.mp4",
    mimeType: "video/mp4",
    fileSize: 48_000_000,
    downloadable: true,
    width: 1920,
    height: 1080,
  };

  const PREPARING_PLAYBACK: VideoPlayback = {
    status: "preparing",
    playbackId: null,
    tokens: null,
    expiresAt: null,
    durationMs: null,
    aspectRatio: "16:9",
  };
</script>

<script lang="ts">
  import { setVideoAdapter } from "@reintersect/tiptap-svelte";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";

  provideStoryZero(() => ({ current: undefined, details: STORY_COMPLETE }));

  setVideoAdapter({
    playbackQueryOptions: (fileUploadId) => ({
      queryKey: ["story-message-attachments-playback", fileUploadId],
      queryFn: () => Promise.resolve(PREPARING_PLAYBACK),
    }),
    transcriptQueryOptions: (fileUploadId) => ({
      queryKey: ["story-message-attachments-transcript", fileUploadId],
      queryFn: () => Promise.resolve({ transcriptStatus: "None" as const, cues: [] }),
    }),
    imageResolver: (image) => image ?? undefined,
    openMoment: () => Promise.resolve("unavailable" as const),
    onOutcome: () => undefined,
  });
</script>

{#snippet attachments(views: readonly MessageAttachmentView[])}
  <QueryClientProvider client={queryClient}>
    <div class="bg-background w-96 p-6">
      <MessageAttachments {views} />
    </div>
  </QueryClientProvider>
{/snippet}

{#snippet preview(key: FixtureKey, view: MessageAttachmentView)}
  <QueryClientProvider client={queryClient}>
    <div class="bg-background w-[28rem] p-6">
      <ImageGallery>
        {#snippet children()}
          <MessageAttachmentPreview
            {view}
            ondownload={() => {}}
            urlsOverride={{ inline: FILE_PREVIEW_FIXTURES[key].url, content: "direct" }}
          />
        {/snippet}
      </ImageGallery>
    </div>
  </QueryClientProvider>
{/snippet}

<Story name="Empty"> {@render attachments([])} </Story>

<Story name="File card"> {@render attachments([fileCard])} </Story>

<Story name="Pending image preview"> {@render attachments([pendingImage])} </Story>

<Story name="Unreachable image"> {@render attachments([unreachableImage])} </Story>

<Story name="Documents, asset routes unreachable without a backend">
  {@render attachments([pdfView, textView, audioView, fontView, spreadsheetView])}
</Story>

<Story name="Tiles beside images">
  {@render attachments([
    pendingImage,
    unreachableImage,
    pdfView,
    docxView,
    spreadsheetView,
    textView,
    audioView,
    pastedText,
  ])}
</Story>

<Story name="File still uploading"> {@render attachments([pendingFile])} </Story>

<Story name="Mixed attachments">
  {@render attachments([pendingImage, unreachableImage, fileCard, textView])}
</Story>

<Story name="Processing video with files">
  {@render attachments([processingVideo, pendingImage, fileCard])}
</Story>

<Story name="PDF preview"> {@render preview("pdf", pdfView)} </Story>

<Story name="Code file preview"> {@render preview("ts", textView)} </Story>

<Story name="Audio preview"> {@render preview("mp3", audioView)} </Story>

<Story name="Font preview"> {@render preview("ttf", fontView)} </Story>

<Story name="Spreadsheet preview"> {@render preview("xlsx", spreadsheetView)} </Story>
