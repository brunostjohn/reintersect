<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { QuoteChromeProps, QuoteTime } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import CornerUpRight from "@lucide/svelte/icons/corner-up-right";
  import { m } from "@reintersect/copy/messages";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import Timestamp from "@reintersect/ui/components/Timestamp";

  interface Props extends QuoteChromeProps {
    author?: string;
    authorCard?: Snippet<[Snippet]>;
    avatar?: Snippet;
    createdAt?: number | null;
    footer?: Snippet;
    href?: string;
    loadingAuthor?: boolean;
    note?: string | null;
    onSourceClick?: (event: MouseEvent) => void;
    sourceAttachment?: Attachment<HTMLAnchorElement>;
    sourceLabel?: string;
    time?: QuoteTime;
  }

  const {
    actions,
    author,
    authorCard,
    avatar,
    bodyAttributes,
    children,
    createdAt,
    footer,
    href,
    loadingAuthor,
    metaAttributes,
    note,
    onSourceClick,
    sourceAttachment,
    sourceLabel,
    time,
  }: Props = $props();
</script>

{#snippet dot()}
  <span class="rei-quote-dot" aria-hidden="true">•</span>
{/snippet}

{#snippet byline()}
  <span class="rei-quote-avatar" class:invisible={!author} aria-hidden="true">
    {@render avatar?.()}
  </span>
  {#if author}
    <span class="rei-quote-author">{author}</span>
  {/if}
{/snippet}

{#snippet source()}
  {#if author && authorCard}
    {@render authorCard(byline)}
  {:else}
    {@render byline()}
  {/if}
  {#if author}
    {#if time}
      {@render dot()}
      <time datetime={time.datetime} class="rei-quote-time">{time.label}</time>
    {/if}
    {#if createdAt != null}
      {@render dot()}
      <Timestamp time={createdAt} size="xs" live={false} class="rei-quote-time" />
    {/if}
  {:else if loadingAuthor}
    <Skeleton tag="span" class="h-3 w-20 rounded-sm" />
  {/if}
  {#if note}
    {#if author}
      {@render dot()}
    {/if}
    <span class="rei-quote-note">{note}</span>
  {/if}
  {#if href}
    <ChevronRight class="rei-quote-chevron" aria-hidden="true" />
  {/if}
{/snippet}

<blockquote class="notiptap rei-quote" data-quote="">
  <div class="rei-quote-rail" aria-hidden="true"></div>
  <div class="rei-quote-column">
    <div class="rei-quote-meta" {...metaAttributes}>
      <CornerUpRight class="rei-quote-icon" aria-hidden="true" />
      <span class="rei-quote-label">{m.editor_quote_fallback_label()}</span>
      {@render actions?.()}
    </div>
    <div class="rei-quote-body" {...bodyAttributes}>{@render children?.()}</div>
    {#if footer}
      <div class="rei-quote-source">{@render footer()}</div>
    {:else if href}
      <a
        class="rei-quote-source"
        {href}
        aria-label={sourceLabel}
        onclick={onSourceClick}
        {@attach sourceAttachment}
      >
        {@render source()}
      </a>
    {:else}
      <div class="rei-quote-source">{@render source()}</div>
    {/if}
  </div>
</blockquote>
