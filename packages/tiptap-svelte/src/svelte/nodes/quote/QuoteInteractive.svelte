<script lang="ts">
  import type { QuoteConversationSource, TextAnchor } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import type { QuoteChromeProps } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName } from "@reintersect/effect/clientUtils";
  import { projectAnchorText, resolveTextAnchor } from "@reintersect/tiptap/isomorphic";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { useCitationSource } from "#svelte/marks/provenance/useCitationSource.svelte.ts";
  import { actorImageUrl } from "#svelte/nodes/mention/actorImage.ts";
  import AuthorFace from "#svelte/nodes/mention/cards/AuthorFace.svelte";
  import { useMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { getQuoteNavigation } from "./navigation";
  import QuoteFrame from "./QuoteFrame.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteConversationSource;
    anchor: TextAnchor;
    linked?: boolean;
  }

  const { source, anchor, linked = true, ...chrome }: Props = $props();

  const { imageResolver, toolkitLogoResolver } = useMentionAdapter();
  const navigation = getQuoteNavigation();
  const citationSource = useCitationSource(() => ({ kind: source.kind, ref: source.id }));

  const citation = $derived(citationSource.current);
  const quoted = $derived(citation.source);
  const author = $derived(quoted?.author ?? null);
  const authorIsApp = $derived(author?.kind === "app");
  const authorIsAgent = $derived(author?.kind === "agent");
  const authorName = $derived(
    quoted ? actorDisplayName(author, m.editor_provenance_unknown_author()) : undefined,
  );
  const href = $derived(linked ? citation.href : undefined);
  const note = $derived.by(() => {
    if (!quoted) return citation.complete ? m.editor_quote_source_unavailable() : null;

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
      isApp={authorIsApp}
      isAgent={authorIsAgent}
      class="relative size-full animate-in fade-in-0 duration-150 motion-reduce:animate-none"
    />
  {/if}
{/snippet}

<QuoteFrame
  author={authorName}
  createdAt={quoted?.createdAt ?? null}
  {note}
  {href}
  {avatar}
  onSourceClick={navigate}
  sourceLabel={m.editor_quote_source_label({
    navigationLabel: citation.navigationLabel,
    author: authorName ?? m.editor_quote_fallback_label(),
  })}
  {...chrome}
/>
