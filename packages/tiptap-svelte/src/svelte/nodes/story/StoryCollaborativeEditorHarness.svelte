<script module lang="ts">
  import type { StoryAgentNoun } from "./types.ts";
  import { STORY_FIXTURE_AVATAR_URL } from "./localStoryRoomFixtures.ts";

  export type StoryCollaborativeEditorMode = "live" | "offline" | "readOnly";

  const AGENT_NOUN: StoryAgentNoun = {
    lower: "Reintersect",
    lowerPlural: "Reintersect agents",
    title: "Reintersect",
    titlePlural: "Reintersect agents",
    indefinite: "Reintersect",
  };

  const ADA = { memberId: "member-ada", name: "Ada Lovelace", avatarUrl: null };

  const GRACE = {
    memberId: "member-grace",
    name: "Grace Hopper",
    avatarUrl: STORY_FIXTURE_AVATAR_URL,
  };
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { onDestroy, untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import { getStoryCollaboration } from "#svelte/editor/presets/storyCollaboration.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import { setStoryEditorAdapter } from "./adapter.ts";
  import { createLocalStoryRoom, scriptStoryPresence } from "./localStoryRoomFixtures.ts";
  import { STORY_FIXTURE_GATE_LABELS } from "./storiesFixtures.ts";

  interface Props {
    content: JSONContent;
    mode?: StoryCollaborativeEditorMode;
  }

  const { content, mode = "live" }: Props = $props();

  setStoryEditorAdapter({
    storyId: "story-mobile-launch",
    audienceLabel: "Acme",
    useGateLabel: (gate) => settledQuery(STORY_FIXTURE_GATE_LABELS[gate()]),
    agentNoun: AGENT_NOUN,
  });

  const initialMode = untrack(() => mode);
  const room = createLocalStoryRoom({
    content: untrack(() => content),
    connected: initialMode !== "offline",
  });
  const left = createTiptap({
    type: "story",
    extensions: getStoryCollaboration({
      document: room.left.document,
      provider: room.left.provider,
      user: ADA,
    }),
  });
  const right = createTiptap({
    type: "story",
    editable: initialMode !== "readOnly",
    extensions: getStoryCollaboration({
      document: room.right.document,
      provider: room.right.provider,
      user: GRACE,
    }),
  });

  $effect(() => {
    if (!left.isAttached || initialMode === "offline") return;

    return untrack(() => scriptStoryPresence({ editor: left.editor, room }));
  });

  onDestroy(() => room.destroy());
</script>

<div class="grid w-full gap-6 bg-background p-6 pt-12 text-base text-foreground lg:grid-cols-2">
  <section class="flex min-w-0 flex-col gap-3">
    <p class="m-0 text-xs font-medium text-muted-foreground">{ADA.name}</p>
    <Tiptap controller={left} />
  </section>

  <section class="flex min-w-0 flex-col gap-3">
    <p class="m-0 text-xs font-medium text-muted-foreground">{GRACE.name}</p>
    <Tiptap controller={right} />
  </section>
</div>
