<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { ReviewStoryScenario } from "./fakeReviewTransport";
  import type { ReviewComment } from "./types.ts";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { STORY_CONVERSATION_ID } from "$lib/components/agents/panel/panelStoryFixtures";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { fakeReviewTransport } from "./fakeReviewTransport";
  import ReviewTab from "./ReviewTab.svelte";
  import { provideReviewComments } from "./reviewComments.svelte";
  import { STORY_REVIEW_COMMENT, storyReviewComments } from "./reviewStoryFixtures";

  interface Props {
    scenario?: ReviewStoryScenario;
    canWrite?: boolean;
    width?: number;
    commentCount?: number;
  }

  const {
    scenario = "populated",
    canWrite = true,
    width = 900,
    commentCount = 0,
  }: Props = $props();

  const STORY_SANDBOX_STATES: Partial<Record<ReviewStoryScenario, string>> = {
    asleep: "Stopped",
    asleepStored: "Stopped",
    expired: "Expired",
  };

  const STORY_ME = {
    id: "member-story",
    user: { firstName: "Bruno", lastName: "St John", name: "Bruno St John", image: null },
  };

  setQueryClientContext(new QueryClient());
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  let savedComments = $state.raw<ReadonlyArray<ReviewComment>>(
    untrack(() =>
      Array.from({ length: commentCount }, (_entry, index) => ({
        ...STORY_REVIEW_COMMENT,
        id: `${STORY_REVIEW_COMMENT.id}-${index}`,
        body: index === 0 ? STORY_REVIEW_COMMENT.body : `Another comment on this line (${index}).`,
      })),
    ),
  );

  setStoryZero(
    (queryName) => {
      if (queryName === "people.meMember") return { current: STORY_ME, details: COMPLETE };
      if (queryName === "reviewComments.forConversation") {
        return { current: savedComments, details: COMPLETE };
      }
      if (queryName === "ai.codingSandbox") {
        return {
          current: { state: STORY_SANDBOX_STATES[scenario] ?? "Running" },
          details: COMPLETE,
        };
      }

      return { current: undefined, details: UNKNOWN };
    },
    (mutation: StoryZeroMutation) => {
      savedComments = storyReviewComments(savedComments, mutation);

      return Promise.resolve();
    },
  );

  provideReviewComments({ conversationId: () => STORY_CONVERSATION_ID });

  const transport = fakeReviewTransport(untrack(() => scenario));
</script>

<Tooltip.Provider>
  <div
    class="h-[760px] max-w-full border border-border/70 bg-background text-foreground"
    style:width="{width}px"
  >
    <ReviewTab
      conversationId={STORY_CONVERSATION_ID}
      conversationType="claudeCode"
      {canWrite}
      active
      {transport}
    />
  </div>
</Tooltip.Provider>
