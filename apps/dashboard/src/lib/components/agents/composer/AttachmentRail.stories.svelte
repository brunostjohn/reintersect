<script module lang="ts">
  import type { ReviewComment } from "$lib/components/agents/panel/review";
  import type { ComposerAttachment, ComposerAttachments } from "./composerAttachments.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AttachmentRail from "./AttachmentRail.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Composer/Attachment rail",
    component: AttachmentRail,
    parameters: { layout: "centered" },
  });

  const POSTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#27272a"/><rect x="24" y="24" width="180" height="16" rx="4" fill="#52525b"/><rect x="24" y="52" width="272" height="104" rx="8" fill="#3f3f46"/></svg>`;
  const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#a1a1aa"/><circle cx="72" cy="72" r="28" fill="#e4e4e7"/></svg>`;

  const POSTER_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(POSTER_SVG)}`;
  const PREVIEW_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PREVIEW_SVG)}`;
  const STORY_FILE = new File(["story"], "story.bin");

  const attachment = (overrides: Partial<ComposerAttachment>): ComposerAttachment => ({
    localId: "story-local",
    conversationId: "story-conversation",
    userMessageId: "story-message",
    file: STORY_FILE,
    fileName: "checkout-walkthrough.mp4",
    mimeType: "video/mp4",
    fileSize: 48_000_000,
    source: "picker",
    status: "uploaded",
    progress: 100,
    ...overrides,
  });

  const uploadingVideo = attachment({
    localId: "video-uploading",
    posterUrl: POSTER_URL,
    durationMs: 83_000,
    status: "uploading",
    progress: 42,
  });

  const probingVideo = attachment({
    localId: "video-probing",
    fileName: "screen-recording.mov",
    mimeType: "video/quicktime",
    status: "queued",
    progress: 0,
  });

  const failedVideo = attachment({
    localId: "video-failed",
    posterUrl: POSTER_URL,
    durationMs: 4_512_000,
    status: "failed",
    progress: 0,
  });

  const image = attachment({
    localId: "image-uploaded",
    fileName: "whiteboard.png",
    mimeType: "image/png",
    fileSize: 820_000,
    previewUrl: PREVIEW_URL,
  });

  const pdf = attachment({
    localId: "document-uploaded",
    fileName: "launch-notes.pdf",
    mimeType: "application/pdf",
    fileSize: 2_400_000,
  });

  const railOf = (items: ComposerAttachment[]): ComposerAttachments => ({
    add: () => undefined,
    remove: () => Promise.resolve(),
    retry: () => undefined,
    take: () => ({ conversationId: "story-conversation", userMessageId: "story-message", items }),
    putBack: () => undefined,
    release: () => undefined,
    userMessageId: "story-message",
    items,
    hasAttachments: items.length > 0,
    isReady: items.every((item) => item.status === "uploaded"),
  });

  const reviewComment = (overrides: Partial<ReviewComment>): ReviewComment => ({
    id: "review-comment",
    conversationId: "story-conversation",
    path: "apps/background-jobs/src/ai/compaction/summarize.test.ts",
    side: "additions",
    startLine: 10,
    endLine: 10,
    excerpt: ['import { ModelProvider } from "@reintersect/database";'],
    body: "Import this from the browser entry so the test doesn't pull in Prisma.",
    ...overrides,
  });

  const reviewComments = [
    reviewComment({}),
    reviewComment({
      id: "review-comment-range",
      path: "packages/effect/src/ai/adapters/claudeCode/index.ts",
      startLine: 6,
      endLine: 9,
      body: "Keep the medium default when no effort is set.",
    }),
  ];
</script>

{#snippet rail(
  items: ComposerAttachment[],
  dropActive = false,
  reviewComments: ReadonlyArray<ReviewComment> = [],
)}
  <div class="bg-background border-border/70 w-[28rem] max-w-full rounded-xl border pb-3">
    <AttachmentRail attachments={railOf(items)} {dropActive} {reviewComments} />
  </div>
{/snippet}

<Story name="Empty drop target" asChild>{@render rail([], true)}</Story>

<Story name="Video uploading" asChild>{@render rail([uploadingVideo])}</Story>

<Story name="Video loading its poster" asChild>{@render rail([probingVideo])}</Story>

<Story name="Video failed" asChild>{@render rail([failedVideo])}</Story>

<Story name="Mixed attachments" asChild>
  {@render rail([uploadingVideo, image, failedVideo, pdf, probingVideo])}
</Story>

<Story name="Review comments" asChild>{@render rail([], false, reviewComments)}</Story>

<Story name="Review comments with files" asChild>
  {@render rail([image, pdf], false, reviewComments)}
</Story>
