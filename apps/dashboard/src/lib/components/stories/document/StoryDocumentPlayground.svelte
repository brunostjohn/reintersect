<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { JSONContent } from "@tiptap/core";
  import type { StoryRunBarRun } from "./runBarState";
  import { getBaseExtensions, storyBlocksById } from "@reintersect/tiptap/isomorphic";
  import {
    MaybeStaticContent,
    PassageAnchors,
    READ_ONLY_RICH_TEXT_CONFIG,
  } from "@reintersect/tiptap-svelte";
  import { Editor } from "@tiptap/core";
  import { HashMap, Option } from "effect";
  import { untrack } from "svelte";
  import StoryPassageReactions from "./StoryPassageReactions.svelte";
  import StoryRunBar from "./StoryRunBar.svelte";
  import StoryTypingContext from "./StoryTypingContext.svelte";
  import { DOCUMENT_STORY_ID } from "./storyDocumentFixtures";

  interface Props {
    content: JSONContent;
    audienceGate?: StoryGate | null;
    caretBlockId?: string;
    mode?: "live" | "static";
    runs?: ReadonlyArray<StoryRunBarRun>;
  }

  const { content, audienceGate = null, caretBlockId, mode = "live", runs = [] }: Props = $props();

  let editor = $state.raw<Editor | null>(null);
  let staticLayer = $state.raw<HTMLElement | null>(null);
  let focused = $state(false);
  let orphaned = $state(0);

  const placeCaret = (mounted: Editor, blockId: string) =>
    Option.map(HashMap.get(storyBlocksById(mounted.state.doc), blockId), ({ pos }) =>
      mounted.commands.focus(pos + 1),
    );

  const mountEditor = (element: HTMLDivElement) => {
    const mounted = new Editor({
      element,
      injectCSS: false,
      content: untrack(() => content),
      editorProps: {
        attributes: {
          class:
            "outline-none text-base leading-7 [&_h1]:mb-4 [&_h1]:text-2xl [&_h1]:font-semibold [&_p]:my-3",
        },
      },
      extensions: [...getBaseExtensions({ type: "story" }), PassageAnchors],
    });
    const syncFocus = () => queueMicrotask(() => (focused = mounted.isFocused));
    const caret = untrack(() => caretBlockId);

    mounted.on("focus", syncFocus);
    mounted.on("blur", syncFocus);
    editor = mounted;
    if (caret !== undefined) placeCaret(mounted, caret);

    return () => {
      mounted.off("focus", syncFocus);
      mounted.off("blur", syncFocus);
      editor = null;
      mounted.destroy();
    };
  };

  const mountStatic = (element: HTMLDivElement) => {
    staticLayer = element;

    return () => {
      staticLayer = null;
    };
  };
</script>

<div class="relative" data-story-document-playground={mode}>
  {#if mode === "static"}
    <div {@attach mountStatic} data-story-layer="static">
      <MaybeStaticContent
        {content}
        type="story"
        config={READ_ONLY_RICH_TEXT_CONFIG}
        memoKey="story-document-playground"
      />
    </div>
  {:else}
    <div {@attach mountEditor}></div>
  {/if}

  <StoryRunBar {editor} {runs} />

  <StoryPassageReactions
    {editor}
    {staticLayer}
    {content}
    storyId={DOCUMENT_STORY_ID}
    onorphanedchange={(keys) => (orphaned = keys.size)}
  />

  <StoryTypingContext {editor} {focused} {audienceGate} />
</div>

<p class="mt-6 text-xs tabular-nums text-muted-foreground" data-testid="story-orphaned-passages">
  {orphaned}
</p>
