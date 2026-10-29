<script module lang="ts">
  const EMPTY_STORY = { type: "doc" };
</script>

<script lang="ts">
  import type { TextAnchor } from "@reintersect/tiptap/isomorphic";
  import type { Editor, JSONContent } from "@tiptap/core";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import {
    StoryPassageAnchorSchema,
    storyReactionAnchorKey,
  } from "@reintersect/tiptap/isomorphic/story/attrs";
  import {
    type CreateAnchorHighlightControllerOptions,
    createEditorAnchorController,
  } from "@reintersect/tiptap-svelte";
  import { mutators, queries } from "@reintersect/zero";
  import { Array, Option, Schema } from "effect";
  import { untrack } from "svelte";
  import { storyReactionsOldestFirst } from "$lib/components/stories/page/storyReactions";
  import { useAnchoredReactionSurface } from "$lib/components/textReactions/anchoredReactionSurface.svelte";
  import TextReactionDrawer from "$lib/components/textReactions/TextReactionDrawer.svelte";
  import TextReactionMarkers from "$lib/components/textReactions/TextReactionMarkers.svelte";
  import TextReactionPopover from "$lib/components/textReactions/TextReactionPopover.svelte";
  import { useZero, useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { storyPassageGroups } from "./passageReactionGroups";
  import { createStaticPassageController } from "./staticPassageController";

  interface Props {
    editor: Editor | null;
    staticLayer?: HTMLElement | null;
    content?: JSONContent | null;
    storyId: string;
    onorphanedchange?: (anchorKeys: ReadonlySet<string>) => void;
  }

  const { editor, staticLayer = null, content = null, storyId, onorphanedchange }: Props = $props();

  const zero = useZero();
  const decodePassage = Schema.decodeUnknownOption(StoryPassageAnchorSchema);

  const reactionsQuery = useZeroQuery(() => queries.stories.reactions({ storyId }));
  const addReaction = useZeroMutation(() => ({
    mutator: mutators.stories.react,
    errorMessage: m.text_reactions_add_failed(),
  }));
  const removeReaction = useZeroMutation(() => ({
    mutator: mutators.stories.unreact,
    errorMessage: m.text_reactions_remove_failed(),
  }));

  const viewerKey = $derived(zero.context?.userId);
  const groups = $derived(
    storyPassageGroups({
      reactions: storyReactionsOldestFirst(reactionsQuery.current ?? []),
      viewerKey,
    }),
  );

  const react = (emoji: string, anchor: TextAnchor) =>
    Option.map(decodePassage(anchor), (passage) => {
      const key = storyReactionAnchorKey(passage);
      const gate = Option.match(
        Array.findFirst(groups, (group) => group.key === key),
        { onNone: () => null, onSome: (group) => group.gate },
      );

      void addReaction.mutate({
        id: createId(),
        storyId,
        emoji,
        createdAt: Date.now(),
        anchor: passage,
        gate,
      });
    });

  const unreact = (emoji: string, anchor: TextAnchor) =>
    Option.map(decodePassage(anchor), (passage) => {
      void removeReaction.mutate({ storyId, emoji, anchorKey: storyReactionAnchorKey(passage) });
    });

  const createController = (options: CreateAnchorHighlightControllerOptions) => {
    const mounted = untrack(() => editor);

    return mounted === null
      ? createStaticPassageController({
          ...options,
          document: untrack(() => content) ?? EMPTY_STORY,
        })
      : createEditorAnchorController({
          editor: mounted,
          onResolvedChange: options.onResolvedChange,
          onLayoutChange: options.onLayoutChange,
        });
  };

  const surface = useAnchoredReactionSurface(() => ({
    id: `story-${storyId}`,
    groups,
    viewerKey,
    react,
    unreact,
    createController,
  }));

  const liveRoot = $derived(editor === null || editor.isDestroyed ? null : editor.view.dom);

  $effect(() => {
    const root = liveRoot ?? (content === null ? null : staticLayer);
    if (root === null) return;

    return untrack(() => surface.attachment(root));
  });

  $effect(() => {
    const orphaned = surface.orphanedKeys;

    untrack(() => onorphanedchange?.(orphaned));
  });
</script>

<TextReactionMarkers anchors={surface} />
<TextReactionPopover anchors={surface} />
<TextReactionDrawer anchors={surface} />
