<script module lang="ts">
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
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
