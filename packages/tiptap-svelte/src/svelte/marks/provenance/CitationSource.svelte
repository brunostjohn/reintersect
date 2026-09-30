<script lang="ts">
  import type { ProvenanceMessageSourceKind } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName } from "@reintersect/effect/clientUtils";
  import { textDocument } from "@reintersect/tiptap/isomorphic";
  import { Skeleton, Timestamp, useIsPhone } from "@reintersect/ui";
  import { usePrefetchIntent } from "@reintersect/ui/usePrefetchIntent";
  import { contentToPlainText } from "#svelte/contentToPlainText.ts";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import { actorImageUrl } from "#svelte/nodes/mention/actorImage.ts";
  import AuthorFace from "#svelte/nodes/mention/cards/AuthorFace.svelte";
  import { useMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import CitationExcerpt from "./CitationExcerpt.svelte";
  import { citationNavigation } from "./citationNavigation.ts";
  import { useDecisionContext } from "./decisionContext.ts";
  import { useCitationSource } from "./useCitationSource.svelte.ts";

  interface Props {
    kind: ProvenanceMessageSourceKind;
    onNavigate: () => void;
    quote: string | null;
    ref: string;
  }

  const { kind, onNavigate, quote, ref }: Props = $props();

  const { imageResolver, toolkitLogoResolver } = useMentionAdapter();
  const isPhone = useIsPhone();
  const decisionContext = useDecisionContext();
  const citationSource = useCitationSource(() => ({ kind, ref }));
  const citation = $derived(citationSource.current);
  const source = $derived(citation.source);
  const intent = usePrefetchIntent();

  useNavigationPrefetch(() =>
    intent.active && citation.href && citation.postId && citation.teamId
      ? {
          kind: "post",
          id: citation.postId,
          teamId: citation.teamId,
          replyId: citation.replyId,
          href: citation.href,
        }
      : undefined,
  );

  const authorName = $derived(
    source
      ? actorDisplayName(source.author, "") ||
          (citation.complete ? m.editor_provenance_unknown_author() : undefined)
      : undefined,
  );
  const authorIsApp = $derived(source?.author?.kind === "app");
  const authorIsAgent = $derived(source?.author?.kind === "agent");

  const collapse = (value: string) => value.replace(/\s+/gu, " ").trim();
  const body = $derived(
    source?.content
      ? collapse(contentToPlainText(source.content as JSONContent, citation.contentType))
      : "",
  );
  const decisionTimestamp = $derived(decisionContext?.().decision?.updatedAt);
  const editedSinceDecision = $derived(
    source?.editedAt != null && decisionTimestamp != null && source.editedAt > decisionTimestamp,
  );

  const createdAt = $derived(source?.createdAt ?? null);

  const navigate = $derived(citationNavigation(citation.href, onNavigate));
</script>

<div
  class="relative flex gap-2.5 rounded-[9px] px-2.5 py-2 transition-colors hover:bg-muted/60"
  aria-busy={citation.loading}
  {@attach intent.attach}
>
  <div class="flex w-5 shrink-0 flex-col items-center">
    {#if source && authorName}
      <AuthorFace
        id={source?.authorId ?? ref}
        name={authorName}
        imageUrl={actorImageUrl(source?.author, { imageResolver, toolkitLogoResolver })}
        isApp={authorIsApp}
        isAgent={authorIsAgent}
        class="size-5 shrink-0"
      />
    {:else if !(citation.complete || citation.error)}
      <Skeleton class="size-5 shrink-0 rounded-full" />
    {:else}
      <span class="size-5 shrink-0"></span>
    {/if}
    <div class="mb-px mt-1.5 w-px flex-1 bg-muted-foreground/35" aria-hidden="true"></div>
  </div>

  <div class="min-w-0 flex-1">
    <div class="flex min-h-5 items-center gap-[7px] text-xs">
      {#if authorName}
        <span class="min-w-0 truncate font-medium text-foreground/75">{authorName}</span>
      {:else if !(citation.complete || citation.error)}
        <Skeleton class="h-3 w-24" />
        <span class="sr-only">{m.common_status_loading()}</span>
      {/if}
      {#if source && kind === "reply"}
        <span class="shrink-0 text-muted-foreground">{m.common_labels_replied()}</span>
      {/if}
      {#if createdAt !== null}
        <Timestamp
          time={createdAt}
          size="xs"
          class="ml-auto shrink-0 whitespace-nowrap text-muted-foreground/80"
        />
      {/if}
      {#if isPhone.current && citation.href !== undefined}
        <a
          href={citation.href}
          onclick={navigate}
          aria-label={citation.navigationLabel}
          class="-my-1 -mr-1 inline-flex min-h-8 shrink-0 items-center px-1 text-xs font-medium text-brand-500 no-underline transition-colors hover:text-brand-600 focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          {m.common_actions_open()}
        </a>
      {/if}
    </div>

    {#if citation.label}
      <p class="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
        {citation.label}
      </p>
    {/if}

    {#if citation.loading}
      <Skeleton class="mt-1 h-4 w-full" />
    {:else if !source && citation.error}
      <p role="alert" class="mt-1 text-[13px] leading-[1.5] text-muted-foreground">
        {m.editor_provenance_load_failed()}
      </p>
    {:else if !source}
      <p class="mt-1 text-[13px] leading-[1.5] text-muted-foreground">
        {m.editor_provenance_message_unavailable()}
      </p>
    {:else if body === ""}
      <p class="mt-1 text-[13px] leading-[1.5] text-muted-foreground">
        {m.editor_provenance_message_empty()}
      </p>
    {:else}
      <p class="mt-1"><CitationExcerpt content={textDocument(body)} quote={quote ?? ""} /></p>
    {/if}

    {#if editedSinceDecision}
      <p class="mt-1 text-xs text-muted-foreground">
        {m.editor_provenance_edited_since_decision()}
      </p>
    {/if}
  </div>

  {#if !isPhone.current && citation.href !== undefined}
    <a
      href={citation.href}
      onclick={navigate}
      aria-label={citation.navigationLabel}
      class="absolute inset-0 rounded-[9px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    ></a>
  {/if}
</div>
