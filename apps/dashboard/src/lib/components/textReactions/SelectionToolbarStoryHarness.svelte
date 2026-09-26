<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { TeamReactionRow } from "./types.ts";
  import {
    buildAnchorTextIndex,
    MaybeStaticContent,
    READ_ONLY_RICH_TEXT_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { provideQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import { ThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import SelectionToolbar from "./SelectionToolbar.svelte";
  import { provideSelectionAnchor } from "./selectionAnchor.svelte";
  import { readSelectionAnchor } from "./selectionSnap.ts";
  import TextReactionMarkers from "./TextReactionMarkers.svelte";
  import { STORY_DOCUMENT, STORY_TARGET } from "./textReactionStoryFixtures.ts";
  import { useTextReactionAnchors } from "./useTextReactionAnchors.svelte.ts";

  interface Props {
    selecting?: string;
    picker?: boolean;
    useOwn?: boolean;
    reactions?: readonly TeamReactionRow[];
  }

  const { selecting, picker = false, useOwn = false, reactions = [] }: Props = $props();

  const selectionAnchor = provideSelectionAnchor();
  const quoteComposer = provideQuoteComposer(new ThreadComposerState());
  const anchors = useTextReactionAnchors(() => ({ target: STORY_TARGET, reactions }));

  const BODY_ATTRIBUTES = {
    "data-anchor-kind": STORY_TARGET.kind,
    "data-anchor-id": STORY_TARGET.id,
    "data-anchor-post-id": STORY_TARGET.postId,
    "data-anchor-team-id": STORY_TARGET.teamId,
  };

  let insertedQuote = $state<readonly JSONContent[] | null>(null);

  $effect(() =>
    quoteComposer.registerTopLevel((nodes) => {
      insertedQuote = nodes;
    }),
  );

  const selectPhrase = (body: HTMLElement, phrase: string) => {
    const index = buildAnchorTextIndex(body);
    const start = index.text.indexOf(phrase);
    const range = start < 0 ? null : index.rangeFromOffsets(start, start + phrase.length);
    const documentSelection = document.getSelection();
    if (!(range && documentSelection)) return;

    documentSelection.removeAllRanges();
    documentSelection.addRange(range);
    if (!picker) return;

    const current = readSelectionAnchor(documentSelection);
    if (current) selectionAnchor.requestPicker(current);
  };

  $effect(() => {
    const body = anchors.container;
    const phrase = selecting;
    if (body === null || phrase === undefined) return;

    const frame = requestAnimationFrame(() => selectPhrase(body, phrase));
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (useOwn && selectionAnchor.current?.magnetic) selectionAnchor.useOwnSelection(true);
  });
</script>

<div class="mx-auto flex max-w-xl flex-col gap-6 px-4 pb-8 pt-24">
  <article class="rounded-lg border bg-card p-5 text-card-foreground">
    <p class="mb-3 text-sm font-medium">Priya Shah</p>
    <div class="relative">
      <MaybeStaticContent
        content={STORY_DOCUMENT}
        memoKey="selection-toolbar-story"
        config={READ_ONLY_RICH_TEXT_CONFIG}
        type="posts"
        {@attach anchors.attachment}
        {...BODY_ATTRIBUTES}
        class="text-base"
      />
      <TextReactionMarkers {anchors} />
    </div>
  </article>

  {#if insertedQuote}
    <pre class="overflow-x-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(
        insertedQuote,
        null,
        2,
      )}</pre>
  {/if}
</div>

<SelectionToolbar />
