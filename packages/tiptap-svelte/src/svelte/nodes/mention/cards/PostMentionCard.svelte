<script lang="ts">
  import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
  import { m } from "@reintersect/copy/messages";
  import { conversationHasByline } from "@reintersect/effect/clientUtils";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { useIsPhone } from "@reintersect/ui/isMobile";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import PreviewExcerpt from "#svelte/preview/PreviewExcerpt.svelte";
  import AuthorFace from "./AuthorFace.svelte";

  interface Props {
    circleName?: string | null;
    circleEmoji?: string | null;
    createdAt?: number | string | null;
    postTitle: string;
    content?: unknown;
    replyCount?: number | null;
    authorId?: string | null;
    authorName?: string;
    authorImageUrl?: string;
    authorImageSrcset?: string;
    authorKind?: ActorIdentityKind;
    href?: string;
    circleHref?: string;
    authorHref?: string;
  }

  const {
    circleName,
    circleEmoji,
    createdAt,
    postTitle,
    content,
    replyCount = 0,
    authorId,
    authorName,
    authorImageUrl,
    authorImageSrcset,
    authorKind,
    href,
    circleHref,
    authorHref,
  }: Props = $props();

  const timestamp = useTimestamp(() => ({ time: new Date(createdAt ?? 0), live: false }));
  const isPhone = useIsPhone();
  const replies = $derived(replyCount ?? 0);
  const byline = $derived(conversationHasByline(authorKind));

  const SEGMENT_CLASS =
    "-mx-1.5 -my-1 rounded-md px-1.5 py-1 no-underline transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none";
</script>

<div class="flex flex-col gap-2.5 px-4 pb-3 pt-3.5">
  <div class="flex items-center gap-1.5 text-xs text-muted-foreground">
    <a href={circleHref} class="flex min-w-0 items-center gap-1.5 {SEGMENT_CLASS}">
      <span class="select-none text-[11px] leading-none">{circleEmoji ?? "#"}</span>
      <span class="min-w-0 truncate font-medium">{circleName}</span>
    </a>
    {#if createdAt != null}
      <span class="ml-auto shrink-0 select-none whitespace-nowrap text-muted-foreground/70">
        {timestamp.time}
      </span>
    {/if}
  </div>

  <a {href} class="block {SEGMENT_CLASS}">
    <p class="line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground">
      {postTitle}
    </p>
    {#if content}
      <PreviewExcerpt {content} class="mt-1.5 text-[13px] leading-[1.5] text-muted-foreground" />
    {/if}
  </a>

  <div class="flex items-center gap-[7px] text-xs text-muted-foreground/80">
    {#if byline}
      <a href={authorHref} class="flex min-w-0 items-center gap-[7px] {SEGMENT_CLASS}">
        {#if authorId}
          <AuthorFace
            id={authorId}
            name={authorName}
            imageUrl={authorImageUrl}
            srcset={authorImageSrcset}
            sizes="16px"
            kind={authorKind}
            class="size-4 shrink-0"
          />
        {/if}
        {#if authorName}
          <span class="min-w-0 truncate">{authorName}</span>
        {:else}
          <Skeleton class="h-3 w-24" aria-hidden="true" />
        {/if}
      </a>
      <span class="shrink-0 select-none">·</span>
    {/if}
    <span class="shrink-0 select-none whitespace-nowrap">
      {m.common_counts_replies({ count: replies })}
    </span>
  </div>

  {#if isPhone.current && href}
    <a
      {href}
      class="mt-1 flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
    >
      {m.mentions_post_card_open()}
    </a>
  {/if}
</div>
