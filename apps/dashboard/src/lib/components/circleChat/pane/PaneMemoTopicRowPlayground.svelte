<script module lang="ts">
  import type { PaneMemoTopicSource } from "./paneMemoTopic";

  export type MemoTopicRowState = "theirs" | "yours" | "unreadable";

  const VIEWER_ID = "member-viewer";

  const AT = Date.UTC(2026, 9, 24, 7, 21);

  const SUMMARY = {
    version: 1,
    headline: "Hiring plan for Q1",
    gist: "Test User 1 wants the senior designer role open next week.",
    topics: [
      {
        title: "Backend hire",
        summary: "The backend role stays on hold until the budget review.",
        segmentSeqs: [0],
      },
      {
        title: "Senior designer hiring",
        summary:
          "Test User 1 wants the senior designer role open next week, with portfolio reviews done by the hiring panel before any onsite interviews.",
        segmentSeqs: [1, 2],
      },
    ],
    items: [],
  };

  const memoFrom = (senderMemberId: string): PaneMemoTopicSource => ({
    voiceMemoTopicIndex: 1,
    voiceMemo: {
      commentId: "comment-memo",
      senderMemberId,
      summary: SUMMARY,
      sender: { user: { firstName: "Test", lastName: "User 1" } },
    },
  });

  const SOURCES: Record<MemoTopicRowState, PaneMemoTopicSource> = {
    theirs: memoFrom("member-sender"),
    yours: memoFrom(VIEWER_ID),
    unreadable: { voiceMemoTopicIndex: 1, voiceMemo: null },
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import PaneMemoTopicRow from "./PaneMemoTopicRow.svelte";
  import { paneMemoTopic } from "./paneMemoTopic";

  interface Props {
    state?: MemoTopicRowState;
    theme?: StoryTheme;
  }

  const { state = "theirs", theme }: Props = $props();

  const memo = $derived(paneMemoTopic(SOURCES[state], VIEWER_ID));
</script>

<ChatStoryProvider {theme} memberId={VIEWER_ID} width="column">
  <div class="py-3" data-pane-memo-topic-story={state}>
    <PaneMemoTopicRow {memo} at={AT} />
  </div>
</ChatStoryProvider>
