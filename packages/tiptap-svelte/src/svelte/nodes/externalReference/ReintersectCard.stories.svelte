<script module lang="ts">
  import {
    CIRCLE_AGENT_ACTOR_ID,
    type ReintersectReferenceDetails,
  } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    REINTERSECT_AGENT_CHAT_DETAILS,
    REINTERSECT_CONVERSATION_DETAILS,
    REINTERSECT_DECISION_DETAILS,
  } from "./connectorRecordFixtures";
  import ReintersectCardStoryHarness from "./ReintersectCardStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Reintersect/Reference Card",
    component: ReintersectCardStoryHarness,
  });

  const createdAt = Date.parse("2026-09-24T09:00:00.000Z");
  const ada = { name: "Ada Lovelace", image: null, email: "ada@reintersect.com" };
  const titleDoc = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const team = { emoji: "✨", name: "Product", slug: "product" };
  const conversationRow = {
    id: "post_1",
    teamId: "circle_1",
    title: titleDoc("Reference primitive"),
    content: titleDoc("Where the build plan for links, chips and blocks lives."),
    createdAt,
    commentCount: 4,
    author: {
      id: "member-ada",
      kind: "member",
      member: { id: "member-ada", userId: "user-ada", user: ada },
    },
    team,
  };
  const agentConversationRow = {
    ...conversationRow,
    author: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent", member: null, appStream: null },
  };
  const decisionRow = {
    id: "decision_1",
    postId: "post_1",
    titleText: "Ship the reference primitive",
    document: titleDoc("Ship chips first, blocks behind the paste menu."),
    createdAt,
    participants: [{ member: { id: "member-ada", user: ada } }],
    post: { title: titleDoc("Reference primitive"), currentDecisionId: "decision_1", team },
  };
  const callDetails: ReintersectReferenceDetails = {
    provider: "reintersect",
    kind: "call",
    access: "full",
    identifier: "call_1",
    url: "https://app.reintersect.com/circles/product/conversation/post_1/call/call_1/summary",
    title: "Pricing review",
    description: null,
    postId: "post_1",
    circleId: "circle_1",
  };
  const callSummary = {
    schemaVersion: 2,
    headline: "The importer launches Thursday at ten percent",
    overview: { text: "The team settled the rollout.", cites: ["s1"] },
    purposes: ["decide"],
    counterpart: null,
    nextSteps: [],
    topics: [],
  };
  const endedCallRow = {
    id: "call_1",
    postId: "post_1",
    teamId: "circle_1",
    transcriptVersion: 1,
    summaryTranscriptVersion: 1,
    status: "ended",
    title: "Pricing review",
    startedAt: createdAt,
    scheduledFor: null,
    durationSeconds: 1860,
    summary: callSummary,
    liveHeadline: null,
    post: { id: "post_1", title: titleDoc("Reference primitive") },
    team,
  };
  const liveCallRow = {
    ...endedCallRow,
    status: "live",
    durationSeconds: null,
    summary: null,
    liveHeadline: "Deciding whether the importer ships behind a flag",
  };
  const untitledCallRow = { ...endedCallRow, title: null, summary: null };
  const momentCallDetails: ReintersectReferenceDetails = {
    ...callDetails,
    url: `${callDetails.url}?segment=12`,
  };
  const messageCallDetails: ReintersectReferenceDetails = {
    ...callDetails,
    url: `${callDetails.url}?pane=chat&message=msg_1`,
  };
  const momentSegment = { id: "segment_12", seq: 12, startMs: 872_000, endMs: 876_500 };
  const agentRow = {
    id: "conversation_1",
    title: "Plan the link cards",
    member: { user: ada },
    messageCount: 12,
    lastMessageAt: createdAt,
  };
</script>

<Story
  name="Loading"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, row: undefined, complete: false }}
/>
<Story
  name="Conversation"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, row: conversationRow }}
/>
<Story
  name="Conversation by the agent"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, row: agentConversationRow }}
/>
<Story name="Decision" args={{ reintersect: REINTERSECT_DECISION_DETAILS, row: decisionRow }} />
<Story name="Agent chat" args={{ reintersect: REINTERSECT_AGENT_CHAT_DETAILS, row: agentRow }} />
<Story
  name="Private conversation"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, row: undefined }}
/>
<Story
  name="Private agent chat"
  args={{ reintersect: REINTERSECT_AGENT_CHAT_DETAILS, row: undefined }}
/>
<Story name="Call loading" args={{ reintersect: callDetails, row: undefined, complete: false }} />
<Story name="Ended call" args={{ reintersect: callDetails, row: endedCallRow }} />
<Story name="Live call" args={{ reintersect: callDetails, row: liveCallRow }} />
<Story
  name="Untitled call without a recap"
  args={{ reintersect: callDetails, row: untitledCallRow }}
/>
<Story name="Private call" args={{ reintersect: callDetails, row: undefined }} />
<Story
  name="Ended call at a moment"
  args={{ reintersect: momentCallDetails, row: endedCallRow, segment: momentSegment }}
/>
<Story
  name="Ended call at a chat message"
  args={{ reintersect: messageCallDetails, row: endedCallRow }}
/>
