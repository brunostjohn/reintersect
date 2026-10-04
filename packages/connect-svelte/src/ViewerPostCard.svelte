<script lang="ts">
  import type { ViewConversationSummary } from "./types";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { setRichContentInteractive } from "@reintersect/tiptap-svelte/adapters";
  import MaybeStaticContent from "@reintersect/tiptap-svelte/components/MaybeStaticContent";
  import { FEED_CARD_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { READ_ONLY_RICH_TEXT_CONFIG } from "@reintersect/tiptap-svelte/readOnlyConfigs";
  import Badge from "@reintersect/ui/components/Badge";
  import Separator from "@reintersect/ui/components/Separator";
  import { Array, Record } from "effect";
  import { useResizeObserver } from "runed";
  import AppChip from "./AppChip.svelte";
  import ExternalAuthorSubtitle from "./ExternalAuthorSubtitle.svelte";
  import ViewerAvatar from "./ViewerAvatar.svelte";
  import ViewerFaceStack from "./ViewerFaceStack.svelte";
  import ViewerReactions from "./ViewerReactions.svelte";
  import ViewerTimestamp from "./ViewerTimestamp.svelte";
  import { useViewerContent } from "./viewerContentStore.svelte";
  import { viewerDocument } from "./viewerDocument";

  interface Props {
    conversation: ViewConversationSummary;
    href: string;
  }

  const { conversation, href }: Props = $props();

  const PREVIEW_VIDEO_MAX_HEIGHT_PX = 140;

  const titleId = $props.id();
  const viewer = useViewerContent();
  setRichContentInteractive(() => false);

  const decision = $derived(conversation.decision);
  const preview = $derived(
    viewerDocument({
      content: conversation.preview,
      hasFile: (fileId) => viewer !== undefined && Record.has(viewer.resources.files, fileId),
    }),
  );
  const hasReplies = $derived(conversation.replyCount > 0);
  const hasReactions = $derived(Array.isNonEmptyReadonlyArray(conversation.reactions));

  let contentContainer = $state<HTMLDivElement | null>(null);
  let overflowing = $state<boolean | null>(null);

  useResizeObserver(
    () => contentContainer,
    ([entry]) => {
      const content = contentContainer?.firstElementChild;
      if (!(entry && content)) return;

      overflowing = content.scrollHeight > entry.contentRect.height;
    },
  );
</script>

<svelte:boundary onerror={(error) => viewer?.reportError(error)}>
  <div class="py-2" data-testid="connect-viewer-card">
    <article
      aria-labelledby={titleId}
      class="relative isolate overflow-hidden rounded-xl border border-muted-foreground/30 transition-colors hover:border-muted-foreground/45 has-[h2_a:focus-visible]:ring-2 has-[h2_a:focus-visible]:ring-ring has-[h2_a:focus-visible]:ring-offset-2 has-[h2_a:focus-visible]:ring-offset-background"
    >
      <div class="mb-4 flex items-center gap-2 p-4 pb-0 sm:p-6 sm:pb-0">
        <ViewerAvatar
          author={conversation.author}
          sizes="(min-width: 640px) 40px, 36px"
          class="size-9 shrink-0 sm:size-10"
        />
        <div class="flex min-w-0 flex-col gap-1">
          <p class="truncate text-sm leading-none tracking-tighter sm:text-base">
            {#if conversation.author.kind === "app"}
              <span class="inline-flex items-center gap-1.5"
                >{conversation.author.name}<AppChip /></span
              >
            {:else}
              {m.connect_viewer_posted({ name: conversation.author.name })}
            {/if}
          </p>
          {#if conversation.author.kind === "external" && conversation.author.workspaceName !== null}
            <ExternalAuthorSubtitle
              workspaceName={conversation.author.workspaceName}
              peerKind={conversation.author.peerKind}
              variant="subtitle"
              class="tracking-tighter"
            />
          {/if}
        </div>
        <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
          {#if decision !== null}
            <Badge variant="secondary" class="select-none gap-1.5 rounded-full font-medium">
              <Gavel class="size-3 text-muted-foreground" aria-hidden="true" />
              {m.connect_viewer_resolved()}
            </Badge>
          {/if}
          <ViewerTimestamp time={conversation.createdAt} class="hidden sm:inline-flex" />
        </div>
      </div>
      <h2
        id={titleId}
        class="mb-2 px-4 text-xl font-semibold tracking-tight [text-wrap:pretty] sm:px-6 sm:text-2xl"
      >
        <a
          {href}
          class="after:absolute after:inset-0 after:z-10 after:rounded-xl focus-visible:outline-none"
        >
          {conversation.title}
        </a>
      </h2>
      <div
        bind:this={contentContainer}
        inert
        class="preview-clip relative mb-6 max-h-[150px] overflow-hidden"
        style:--video-max-h="{PREVIEW_VIDEO_MAX_HEIGHT_PX}px"
        data-overflowing={overflowing === null ? undefined : String(overflowing)}
      >
        {#if decision !== null}
          <div class="relative px-4 pt-3 sm:px-6">
            <div class="flex items-center gap-2 text-muted-foreground">
              <Gavel class="size-3.5" aria-hidden="true" />
              <p class="text-[11px] font-semibold uppercase tracking-[0.08em]">
                {m.connect_viewer_decision_title()}
              </p>
            </div>
            <p
              class="mt-1.5 text-[14px] font-semibold leading-snug text-foreground [text-wrap:pretty]"
            >
              {decision.title}
            </p>
            {#if decision.summary !== ""}
              <p class="mt-1 text-[13px] leading-relaxed text-muted-foreground [text-wrap:pretty]">
                {decision.summary}
              </p>
            {/if}
          </div>
        {:else}
          <svelte:boundary onerror={(error) => viewer?.reportError(error)}>
            <MaybeStaticContent
              content={preview}
              memoKey={`connect-view:${conversation.id}:preview:${conversation.editedAt ?? conversation.createdAt}`}
              type="posts"
              config={READ_ONLY_RICH_TEXT_CONFIG}
              imageColumn={FEED_CARD_IMAGE_COLUMN}
              videoPresentation="poster"
              class="pointer-events-none relative overflow-hidden px-4 text-base sm:px-6"
            />

            {#snippet failed()}
              <div class="h-6" aria-hidden="true"></div>
            {/snippet}
          </svelte:boundary>
        {/if}
      </div>
      {#if hasReplies || hasReactions}
        <div class="mb-6 flex min-h-8 select-none flex-wrap items-center px-4 sm:px-6">
          {#if hasReplies}
            <div class="flex shrink-0 items-center gap-2 pl-1">
              {#if conversation.participants.length > 0}
                <ViewerFaceStack faces={conversation.participants} keyOf={({ id }) => id} size="xs">
                  {#snippet face(participant, slot)}
                    <ViewerAvatar author={participant} sizes={slot.sizes} class={slot.class} />
                  {/snippet}
                </ViewerFaceStack>
              {/if}
              <p class="text-xs leading-none text-muted-foreground">
                {m.connect_viewer_reply_count({ count: conversation.replyCount })}
              </p>
            </div>
          {/if}
          {#if hasReplies && hasReactions}
            <Separator orientation="vertical" class="mx-2 h-4" />
          {/if}
          <ViewerReactions reactions={conversation.reactions} interactive={false} />
        </div>
      {/if}
    </article>
  </div>

  {#snippet failed()}
    <a
      {href}
      class="block rounded-xl py-4 text-base font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="connect-viewer-card"
    >
      {conversation.title}
    </a>
  {/snippet}
</svelte:boundary>

<style>
  .preview-clip::after {
    content: "";
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    height: 100px;
    pointer-events: none;
    background-image: linear-gradient(to bottom, transparent, hsl(var(--background)));
    opacity: var(--preview-fade, 0);
  }

  .preview-clip[data-overflowing="true"] {
    --preview-fade: 1;
  }

  @supports (animation-timeline: scroll()) {
    .preview-clip {
      animation: preview-overflows linear both;
      animation-timeline: scroll(self);
    }
  }

  @keyframes preview-overflows {
    from,
    to {
      --preview-fade: 1;
    }
  }
</style>
