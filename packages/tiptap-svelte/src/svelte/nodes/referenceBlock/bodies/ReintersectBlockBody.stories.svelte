<script module lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
  import type {
    ReintersectConversationData,
    ReintersectDecisionData,
    ReintersectMessageData,
    ReintersectPostData,
  } from "#svelte/nodes/externalReference/types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    REINTERSECT_AGENT_CHAT_DETAILS,
    REINTERSECT_CALL_DATA,
    REINTERSECT_CALL_MOMENT_DATA,
    REINTERSECT_CALL_MOMENT_DETAILS,
    REINTERSECT_CONVERSATION_DETAILS,
    REINTERSECT_DECISION_DETAILS,
  } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";
  import {
    REINTERSECT_ADA,
    REINTERSECT_CIRCLE,
    REINTERSECT_CIRCLE_DETAILS,
    REINTERSECT_PERSON,
    REINTERSECT_PERSON_DETAILS,
    REINTERSECT_STORY_DETAILS,
    REINTERSECT_STORY_WAITING,
  } from "#svelte/nodes/externalReference/reintersectTargetFixtures.ts";
  import ReintersectBlockStoryGallery from "./ReintersectBlockStoryGallery.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/References/Reintersect Blocks",
    component: ReintersectBlockStoryGallery,
  });

  const createdAt = Date.parse("2026-10-23T09:00:00.000Z");
  const circle = { emoji: "✨", name: "Product", href: "/circles/product" };
  const ada = {
    id: "member-ada",
    kind: "member",
    name: "Ada Lovelace",
    imageUrl: undefined,
    imageSrcset: undefined,
    href: "/people/member-ada",
  } as const;
  const paragraph = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

  const post: ReintersectPostData = {
    id: "post_1",
    title: paragraph("Reference primitive"),
    content: null,
    createdAt,
    replyCount: 4,
    currentDecisionId: "decision_1",
    currentDecisionTitle: "Ship chips first, blocks behind the paste menu.",
    href: "/circles/product/conversation/post_1",
    circle,
    author: ada,
  };
  const decision: ReintersectDecisionData = {
    id: "decision_1",
    postId: "post_1",
    titleText: "Ship chips first, blocks behind the paste menu.",
    document: null,
    createdAt,
    href: "/circles/product/conversation/post_1#decision-decision_1",
    post: { title: null, currentDecisionId: "decision_1", circle },
    participants: [
      {
        role: "action_owner",
        memberId: "member-ada",
        member: { id: "member-ada", name: "Ada Lovelace", imageUrl: undefined },
      },
    ],
  };
  const agentChat: ReintersectConversationData = {
    title: "Plan the link cards",
    ownerName: "Ada Lovelace",
    messageCount: 12,
    lastMessageAt: createdAt,
    href: "/agents/conversation_1",
  };
  const messageDetails: ReintersectReferenceDetails = {
    provider: "reintersect",
    kind: "message",
    access: "restricted",
    identifier: "message_1",
    url: "https://app.reintersect.com/circles/product#chat-message_1",
    title: "Message",
    description: null,
  };
  const message: ReintersectMessageData = {
    id: "message_1",
    content: paragraph("Chips first, then blocks behind the paste menu."),
    createdAt,
    href: "/circles/product#chat-message_1",
    circle,
    author: ada,
  };

  const everyKind = [
    { details: REINTERSECT_CONVERSATION_DETAILS, reintersect: { post } },
    { details: messageDetails, reintersect: { message } },
    { details: REINTERSECT_DECISION_DETAILS, reintersect: { decision } },
    { details: REINTERSECT_AGENT_CHAT_DETAILS, reintersect: { conversation: agentChat } },
    {
      details: REINTERSECT_CALL_MOMENT_DETAILS,
      reintersect: { call: REINTERSECT_CALL_DATA, callMoment: REINTERSECT_CALL_MOMENT_DATA },
    },
    {
      details: REINTERSECT_STORY_DETAILS,
      reintersect: {
        story: REINTERSECT_STORY_WAITING,
        people: [REINTERSECT_PERSON, REINTERSECT_ADA],
      },
    },
    { details: REINTERSECT_PERSON_DETAILS, reintersect: { people: [REINTERSECT_PERSON] } },
    { details: REINTERSECT_CIRCLE_DETAILS, reintersect: { circle: REINTERSECT_CIRCLE } },
  ];
  const everyKindRestricted = everyKind.map(({ details }) => ({ details, reintersect: {} }));
</script>

<Story name="Every kind" args={{ cases: everyKind }} />
<Story
  name="Every kind light"
  parameters={{ darkMode: { current: "light" } }}
  args={{ cases: everyKind }}
/>
<Story name="Every kind restricted" args={{ cases: everyKindRestricted }} />
