<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReplyHint from "./ReplyHint.svelte";
  import ReplyHintPlayground, {
    STORY_HINT_POST_ID,
    STORY_HINT_REPLY_ID,
  } from "./ReplyHintPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Reply hint",
    parameters: { layout: "fullscreen" },
  });

  const HINT = { postId: STORY_HINT_POST_ID, replyId: STORY_HINT_REPLY_ID };

  const DAY_MS = 24 * 60 * 60 * 1000;

  const DECISION_CITATION = {
    kind: "decision" as const,
    decisionId: "decision-launch-note",
    postId: "post-launch-sequence",
    teamSlug: "all-hands",
    title: "Send the launch note the morning the pricing page ships",
    permalink: "https://app.reintersect.com/circles/all-hands/conversation/post-launch-sequence",
  };

  const MEMORY_CITATIONS = [
    {
      kind: "memory" as const,
      memoryId: "memory-launch-note-owner",
      memoryKind: "commitment",
      text: "Austin owns the launch note and sends it once pricing is live.",
      recordedOn: Date.now() - 6 * DAY_MS,
      sourceLabel: "Launch retro",
      permalink: "https://app.reintersect.com/circles/all-hands/conversation/post-launch-retro",
    },
    {
      kind: "memory" as const,
      memoryId: "memory-pricing-page-date",
      memoryKind: "work_state",
      text: "The pricing page is in review and ships on Thursday unless legal comes back with changes to the plan names.",
      recordedOn: Date.now() - 2 * DAY_MS,
      sourceLabel: null,
      permalink: null,
    },
  ];

  const CALL_CITATIONS = [
    {
      kind: "memory" as const,
      memoryId: "memory-launch-note-call",
      memoryKind: "commitment",
      text: "Austin said he'd send the launch note the morning pricing goes live.",
      recordedOn: Date.now() - DAY_MS,
      sourceLabel: "Call · Launch sync · 14:02",
      permalink:
        "https://app.reintersect.com/circles/all-hands/conversation/post-launch-sequence/call/call-launch-sync/summary?source=citation&segment=31",
    },
    MEMORY_CITATIONS[1],
  ];

  const ANSWER =
    "The launch note goes out the morning the pricing page ships, and Austin sends it.";
</script>

<Story name="Answered with a decision">
  <ReplyHintPlayground
    hint={{ status: "answered", answer: ANSWER, citations: [DECISION_CITATION] }}
  >
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>

<Story name="Answered with memories">
  <ReplyHintPlayground hint={{ status: "answered", answer: ANSWER, citations: MEMORY_CITATIONS }}>
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>

<Story name="Answered with both">
  <ReplyHintPlayground
    hint={{ status: "answered", answer: ANSWER, citations: [DECISION_CITATION, ...MEMORY_CITATIONS] }}
  >
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>

<Story name="Answered from a call">
  <ReplyHintPlayground hint={{ status: "answered", answer: ANSWER, citations: CALL_CITATIONS }}>
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>

<Story name="Dismissed">
  <ReplyHintPlayground
    hint={{ status: "answered", answer: ANSWER, citations: [DECISION_CITATION] }}
    dismissed={[STORY_HINT_REPLY_ID]}
  >
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>

<Story name="No hint">
  <ReplyHintPlayground hint="missing">
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>

<Story name="Still loading">
  <ReplyHintPlayground hint="loading">
    <ReplyHint {...HINT} />
  </ReplyHintPlayground>
</Story>
