<script lang="ts">
  import type { QuoteConversationSource, TextAnchor } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import type { QuoteChromeProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName } from "@reintersect/effect/clientUtils";
  import {
    projectAnchorText,
    quoteSourceHash,
    quoteSourceLabel,
    resolveTextAnchor,
  } from "@reintersect/tiptap/isomorphic";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { useCitationSource } from "#svelte/marks/provenance/useCitationSource.svelte.ts";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import { actorImageUrl } from "#svelte/nodes/mention/actorImage.ts";
  import AuthorFace from "#svelte/nodes/mention/cards/AuthorFace.svelte";
  import { useMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { getQuoteNavigation } from "./navigation";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteConversationSource;
    anchor: TextAnchor;
    interactive?: boolean;
    linked?: boolean;
  }

  const { source, anchor, interactive = true, linked = true, ...chrome }: Props = $props();

  const { imageResolver, imageSrcsetResolver, toolkitLogoResolver } = useMentionAdapter();
  const navigation = getQuoteNavigation();
  const citationSource = useCitationSource(() => ({ kind: source.kind, ref: source.id }));
  const intent = usePrefetchIntent();

  const citation = $derived(citationSource.current);
  const quoted = $derived(citation.source);
  const author = $derived(quoted?.author ?? null);
  const authorIsApp = $derived(author?.kind === "app");
  const authorIsAgent = $derived(author?.kind === "agent");
  const authorName = $derived.by(() => {
    if (!quoted) return undefined;

    const name = actorDisplayName(author, "");
    return name || (citation.complete ? m.editor_provenance_unknown_author() : undefined);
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
      imageUrl={actorImageUrl(author, { imageResolver, toolkitLogoResolver })}
      srcset={author?.member?.user ? imageSrcsetResolver?.(author.member.user) : undefined}
      sizes="16px"
      isApp={authorIsApp}
      isAgent={authorIsAgent}
      class="relative size-full"
    />
  {/if}
{/snippet}

<QuoteFrame
  author={authorName}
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
