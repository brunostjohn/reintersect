<script lang="ts">
  import type { ProvenanceSourceKind } from "@reintersect/tiptap/isomorphic";
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { actorDisplayName } from "@reintersect/effect/clientUtils";
  import { Timestamp, useIsPhone } from "@reintersect/ui";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { contentToPlainText } from "#svelte/contentToPlainText.ts";
  import { actorImageUrl } from "#svelte/nodes/mention/actorImage.ts";
  import AuthorFace from "#svelte/nodes/mention/cards/AuthorFace.svelte";
  import { useMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { useDecisionContext } from "./decisionContext.ts";
  import { useCitationSource } from "./useCitationSource.svelte.ts";

  interface Props {
    kind: ProvenanceSourceKind;
    onNavigate: () => void;
    quote: string | null;
    ref: string;
  }

  const { kind, onNavigate, quote, ref }: Props = $props();

  const CONTEXT_WINDOW = 90;

  const { imageResolver, toolkitLogoResolver } = useMentionAdapter();
  const isPhone = useIsPhone();
  const decisionContext = useDecisionContext();
  const citationSource = useCitationSource(() => ({ kind, ref }));
  const citation = $derived(citationSource.current);
  const source = $derived(citation.source);

  const authorName = $derived(
    actorDisplayName(source?.author, m.editor_provenance_unknown_author()),
  );
  const authorIsApp = $derived(source?.author?.kind === "app");
  const authorIsAgent = $derived(source?.author?.kind === "agent");

  const collapse = (value: string) => value.replace(/\s+/gu, " ").trim();
  const body = $derived(
    source?.content
      ? collapse(contentToPlainText(source.content as JSONContent, citation.contentType))
      : "",
  );
  const needle = $derived(quote === null ? "" : collapse(quote));
  const matchIndex = $derived(
    needle === "" || body === ""
      ? -1
      : body.toLocaleLowerCase().indexOf(needle.toLocaleLowerCase()),
  );

  const before = $derived(matchIndex <= 0 ? "" : body.slice(0, matchIndex));
  const matched = $derived(
    matchIndex < 0 ? "" : body.slice(matchIndex, matchIndex + needle.length),
  );
  const after = $derived(matchIndex < 0 ? "" : body.slice(matchIndex + needle.length));
  const leading = $derived(
    before.length > CONTEXT_WINDOW ? `…${before.slice(-CONTEXT_WINDOW)}` : before,
  );
  const trailing = $derived(
    after.length > CONTEXT_WINDOW ? `${after.slice(0, CONTEXT_WINDOW)}…` : after,
  );
  const decisionTimestamp = $derived(decisionContext?.().decision?.updatedAt);
  const editedSinceDecision = $derived(
    source?.editedAt != null && decisionTimestamp != null && source.editedAt > decisionTimestamp,
  );

  const createdAt = $derived(source?.createdAt ?? null);

  const navigate = (event: MouseEvent) => {
    if (
      citation.href === undefined ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    event.preventDefault();
    void goto(citation.href).then(onNavigate).catch(captureException);
  };
</script>

<div class="relative flex gap-2.5 rounded-[9px] px-2.5 py-2 transition-colors hover:bg-muted/60">
  <div class="flex w-5 shrink-0 flex-col items-center">
    <AuthorFace
      id={source?.authorId ?? ref}
      name={authorName}
      imageUrl={actorImageUrl(source?.author, { imageResolver, toolkitLogoResolver })}
      isApp={authorIsApp}
      isAgent={authorIsAgent}
      class="size-5 shrink-0"
    />
    <div class="mb-px mt-1.5 w-px flex-1 bg-muted-foreground/35" aria-hidden="true"></div>
  </div>

  <div class="min-w-0 flex-1">
    <div class="flex min-h-5 items-center gap-[7px] text-xs">
      <span class="min-w-0 truncate font-medium text-foreground/75">{authorName}</span>
      {#if kind === "reply"}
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

    {#if body === ""}
      <p class="mt-1 text-[13px] leading-[1.5] text-muted-foreground">
        {m.editor_provenance_message_unavailable()}
      </p>
    {:else if matchIndex < 0}
      <p class="mt-1 text-[13px] leading-[1.5] text-muted-foreground">{body}</p>
    {:else}
      <!-- biome-ignore format: whitespace around the highlight is rendered, so these must stay adjacent -->
      <p class="mt-1 text-[13px] leading-[1.5] text-muted-foreground">{leading}<mark
          class="bg-transparent font-medium text-foreground">{matched}</mark>{trailing}</p>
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
