<script lang="ts">
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { type CatchUpMemory, catchUpFingerprint, selectCatchUpLines } from "./catchUpLines";
  import { useDismissedCatchUp } from "./dismissedCatchUp.svelte";

  interface StoryMemory {
    readonly kind: "decision" | "profile" | "work_state" | "commitment";
    readonly text: string;
    readonly postId?: string;
    readonly salience?: "core" | "useful";
  }

  type StoryMemories = "loading" | "error" | readonly StoryMemory[];

  interface Props {
    children: Snippet;
    memories?: StoryMemories;
    dismissedCircleId?: string;
  }

  const HOUR_MS = 60 * 60 * 1000;
  const RECORDED_AT = Date.now() - 3 * HOUR_MS;

  const { children, memories = "loading", dismissedCircleId }: Props = $props();

  const rows = $derived(
    memories === "loading" || memories === "error"
      ? []
      : memories.map((memory, index) => ({
          id: `memory-story-${index}`,
          kind: memory.kind,
          text: memory.text,
          createdAt: RECORDED_AT + index,
          salience: memory.salience ?? "useful",
          validUntil: null,
          provenance: memory.postId === undefined ? undefined : { postId: memory.postId },
        })),
  );

  provideStoryZero(() => {
    if (memories === "loading") return { current: [], details: STORY_UNKNOWN };
    if (memories === "error") return { current: [], details: STORY_ERRORED };

    return { current: rows, details: STORY_COMPLETE };
  });

  const dismissedCatchUp = useDismissedCatchUp();

  untrack(() => {
    if (dismissedCircleId === undefined) return;

    dismissedCatchUp.bindUser(STORY_ZERO_SESSION.userId);
    dismissedCatchUp.dismiss(
      dismissedCircleId,
      catchUpFingerprint(selectCatchUpLines(rows as unknown as CatchUpMemory[], Date.now())),
    );
  });
</script>

<main class="bg-background text-foreground min-h-screen">
  {@render children()}
</main>
