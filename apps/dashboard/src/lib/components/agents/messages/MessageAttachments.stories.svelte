<script module lang="ts">
  import type { VideoPlayback } from "@reintersect/tiptap-svelte";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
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

  const fileCard: MessageAttachmentView = {
    fileUploadId: "story-file-report",
    fileName: "quarterly-report.pdf",
    mimeType: "application/pdf",
    fileSize: 4 * 1024 * 1024,
    downloadable: true,
  };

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

<Story name="Empty"> {@render attachments([])} </Story>

<Story name="File card"> {@render attachments([fileCard])} </Story>

<Story name="Pending image preview"> {@render attachments([pendingImage])} </Story>

<Story name="Unreachable image"> {@render attachments([unreachableImage])} </Story>

<Story name="Mixed attachments">
  {@render attachments([pendingImage, unreachableImage, fileCard])}
</Story>

<Story name="Processing video with files">
  {@render attachments([processingVideo, pendingImage, fileCard])}
</Story>
