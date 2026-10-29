<script lang="ts">
  import type { QuoteConversationSource, TextAnchor } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { CitationDataAdapter } from "#svelte/marks/provenance/types.ts";
  import type { QuoteChromeProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    projectAnchorText,
    quoteSourceHash,
    quoteSourceLabel,
    resolveTextAnchor,
  } from "@reintersect/tiptap/isomorphic";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { captureException } from "@sentry/svelte";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { useCitationSource } from "#svelte/marks/provenance/useCitationSource.svelte.ts";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import AuthorFace from "#svelte/nodes/mention/cards/AuthorFace.svelte";
  import { useMentionDataAdapter } from "#svelte/nodes/mention/dataAdapter.ts";
  import { getQuoteNavigation } from "./navigation";
  import QuoteAuthorCard from "./QuoteAuthorCard.svelte";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    data: CitationDataAdapter;
    source: QuoteConversationSource;
    anchor: TextAnchor;
    interactive?: boolean;
    linked?: boolean;
  }

  const { data, source, anchor, interactive = true, linked = true, ...chrome }: Props = $props();

  const adapter = untrack(() => data);
  const navigation = getQuoteNavigation();
  const citationSource = useCitationSource(adapter, () => ({ kind: source.kind, ref: source.id }));
  const intent = usePrefetchIntent();
  const mentionData = useMentionDataAdapter();

  const citation = $derived(citationSource.current);
  const quoted = $derived(citation.source);
  const author = $derived(quoted?.author ?? null);
  const cardMemberId = $derived(
    interactive && mentionData !== undefined && author?.kind === "member" ? author.id : null,
  );
  const authorName = $derived.by(() => {
    if (!quoted) return undefined;

    return author?.name || (citation.complete ? m.editor_provenance_unknown_author() : undefined);
  });
  const loadingAuthor = $derived(!(authorName || citation.complete || citation.error));
  const href = $derived.by(() => {
    if (!linked) return undefined;
    return interactive ? citation.href : quoteSourceHash(source);
  });
  useNavigationPrefetch(() =>
    interactive && intent.active && href && citation.postId && citation.teamId
      ? {
          kind: "post",
          id: citation.postId,
          teamId: citation.teamId,
          replyId: citation.replyId,
          href,
        }
      : undefined,
  );
  const note = $derived.by(() => {
    if (citation.error) return m.editor_quote_source_load_failed();
    if (!quoted) {
      return citation.complete ? m.editor_quote_source_unavailable() : null;
    }
    if (quoted.content === null) return null;

    const text = projectAnchorText(quoted.content as JSONContent);

    return resolveTextAnchor({ text, anchor }) === null
      ? m.editor_quote_edited_since_quoted()
      : null;
  });

  const navigate = (event: MouseEvent) => {
    if (
      href === undefined ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    event.preventDefault();
    void goto(href)
      .then(() => navigation?.flash(source, anchor))
      .catch(captureException);
  };
</script>

{#snippet avatar()}
  {#if quoted && authorName !== undefined}
    <AuthorFace
      id={quoted.authorId ?? source.id}
      name={authorName}
      imageUrl={author?.imageUrl}
      srcset={author?.imageSrcset}
      sizes="16px"
      kind={author?.kind}
      class="relative size-full"
    />
  {/if}
{/snippet}

{#snippet authorCard(byline: Snippet)}
  {#if mentionData && cardMemberId && authorName}
    <QuoteAuthorCard data={mentionData} memberId={cardMemberId} name={authorName}>
      {@render byline()}
    </QuoteAuthorCard>
  {:else}
    {@render byline()}
  {/if}
{/snippet}

<QuoteFrame
  author={authorName}
  authorCard={cardMemberId === null ? undefined : authorCard}
  createdAt={quoted?.createdAt ?? null}
  {note}
  {loadingAuthor}
  {href}
  {avatar}
  onSourceClick={interactive ? navigate : undefined}
  sourceAttachment={interactive ? intent.attach : undefined}
  sourceLabel={interactive
    ? m.editor_quote_source_label({
        navigationLabel: citation.navigationLabel,
        author: authorName ?? m.editor_quote_fallback_label(),
      })
    : quoteSourceLabel(source)}
  {...chrome}
/>
