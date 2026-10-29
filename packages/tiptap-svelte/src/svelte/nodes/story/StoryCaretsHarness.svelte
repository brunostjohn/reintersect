<script module lang="ts">
  import type { StoryAgentNoun } from "./types.ts";

  const AGENT_NOUN: StoryAgentNoun = {
    lower: "Reintersect",
    lowerPlural: "Reintersect agents",
    title: "Reintersect",
    titlePlural: "Reintersect agents",
    indefinite: "Reintersect",
  };

  const VIEWER = { memberId: "member-ada", name: "Ada Lovelace", avatarUrl: null };
</script>

<script lang="ts">
  import type { StoryCaretScene } from "./storyCaretScenes.ts";
  import { onDestroy, untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import { getStoryCollaboration } from "#svelte/editor/presets/storyCollaboration.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import { setStoryEditorAdapter } from "./adapter.ts";
  import { createLocalStoryRoom } from "./localStoryRoomFixtures.ts";
  import { STORY_FIXTURE_GATE_LABELS } from "./storiesFixtures.ts";
  import { placeStoryCaretScene, STORY_CARET_SCENE_CONTENT } from "./storyCaretScenes.ts";

  interface Props {
    scene: StoryCaretScene;
  }

  const { scene }: Props = $props();

  setStoryEditorAdapter({
    storyId: "story-mobile-launch",
    audienceLabel: "Acme",
    useGateLabel: (gate) => settledQuery(STORY_FIXTURE_GATE_LABELS[gate()]),
    agentNoun: AGENT_NOUN,
  });

  const room = createLocalStoryRoom({ content: STORY_CARET_SCENE_CONTENT, connected: true });
  const controller = createTiptap({
    type: "story",
    extensions: getStoryCollaboration({
      document: room.left.document,
      provider: room.left.provider,
      user: VIEWER,
    }),
  });

  $effect(() => {
    if (!controller.isAttached) return;

    return untrack(() => placeStoryCaretScene({ editor: controller.editor, room, scene }));
  });

  onDestroy(() => room.destroy());
</script>

<div class="w-full max-w-2xl bg-background px-6 pb-6 pt-14 text-base text-foreground">
  <Tiptap {controller} />
</div>
