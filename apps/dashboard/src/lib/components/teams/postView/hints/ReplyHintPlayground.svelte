<script module lang="ts">
  export const STORY_HINT_POST_ID = "post-story";
  export const STORY_HINT_REPLY_ID = "reply-story";
</script>

<script lang="ts">
  import type { PostReplyHintCitation, PostReplyHintStatus } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { dismissedReplyHintsStorageKey } from "./dismissedReplyHints.svelte";

  interface StoryHint {
    readonly status: PostReplyHintStatus;
    readonly answer?: string;
    readonly citations?: ReadonlyArray<PostReplyHintCitation>;
  }

  type StoryHintState = "loading" | "missing" | StoryHint;

  interface Props {
    children: Snippet;
    hint?: StoryHintState;
    dismissed?: ReadonlyArray<string>;
  }

  const HOUR_MS = 60 * 60 * 1000;
  const WRITTEN_AT = Date.now() - 2 * HOUR_MS;

  const { children, hint = "loading", dismissed = [] }: Props = $props();

  // svelte-ignore state_referenced_locally
  localStorage.setItem(
    dismissedReplyHintsStorageKey(STORY_ZERO_SESSION.userId),
    JSON.stringify(dismissed),
  );

  provideStoryZero(() => {
    if (hint === "loading") return { current: undefined, details: STORY_UNKNOWN };
    if (hint === "missing") return { current: undefined, details: STORY_COMPLETE };

    return {
      current: {
        id: "hint-story",
        organizationId: STORY_ZERO_SESSION.orgId,
        postId: STORY_HINT_POST_ID,
        replyId: STORY_HINT_REPLY_ID,
        status: hint.status,
        answer: hint.answer,
        citations: hint.citations ?? [],
        promptVersion: "search-answer-3",
        modelId: "openai/gpt-5.6-luna",
        createdAt: WRITTEN_AT,
        updatedAt: WRITTEN_AT,
      },
      details: STORY_COMPLETE,
    };
  });
</script>

<main class="bg-background text-foreground min-h-screen">
  <div class="mx-auto w-full max-w-[704px] px-2 py-10 sm:px-6">
    <div class="flex flex-col rounded-lg border bg-muted/50">
      <div class="flex flex-col gap-2 pb-3 pt-3 sm:pb-4 sm:pt-4">
        <div class="flex items-center gap-1.5 px-3 sm:px-4">
          <span class="size-6 shrink-0 rounded-full bg-muted"></span>
          <p class="text-sm font-medium leading-none">Fabia Moreno</p>
          <span class="text-[11px] text-muted-foreground">2h</span>
        </div>

        <p class="mb-1 mt-1 px-3 text-base sm:px-4">
          Do we still send the launch note before the pricing page ships?
        </p>

        {@render children()}
      </div>
    </div>
  </div>
</main>
