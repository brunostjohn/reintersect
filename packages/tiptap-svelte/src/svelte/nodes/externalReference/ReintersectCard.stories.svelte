<script module lang="ts">
  import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
  import type {
    ReintersectAuthorData,
    ReintersectCallData,
    ReintersectConversationData,
    ReintersectDecisionData,
    ReintersectPostData,
  } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    REINTERSECT_AGENT_CHAT_DETAILS,
    REINTERSECT_CONVERSATION_DETAILS,
    REINTERSECT_DECISION_DETAILS,
  } from "./connectorRecordFixtures";
  import ReintersectCardStoryHarness from "./ReintersectCardStoryHarness.svelte";
  import {
    REINTERSECT_ADA,
    REINTERSECT_CIRCLE,
    REINTERSECT_CIRCLE_DETAILS,
    REINTERSECT_CIRCLE_EXTERNAL,
    REINTERSECT_CIRCLE_EXTERNAL_DETAILS,
    REINTERSECT_DANA,
    REINTERSECT_PERSON,
    REINTERSECT_PERSON_DETAILS,
    REINTERSECT_SAM,
    REINTERSECT_STORY,
    REINTERSECT_STORY_DETAILS,
    REINTERSECT_STORY_DISMISSED,
    REINTERSECT_STORY_LONG,
    REINTERSECT_STORY_MERGED,
    REINTERSECT_STORY_MOVED_TO,
    REINTERSECT_STORY_WAITING,
    REINTERSECT_STORY_WAITING_MIXED,
    REINTERSECT_STORY_WAITING_OUTSIDE,
    REINTERSECT_STORY_WAITING_PROBABLE,
  } from "./reintersectTargetFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/Reintersect/Reference Card",
    component: ReintersectCardStoryHarness,
  });

  const createdAt = Date.parse("2026-09-24T09:00:00.000Z");
  const titleDoc = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  const circle = { emoji: "✨", name: "Product", href: "/circles/product" };
  const ada: ReintersectAuthorData = {
    id: "member-ada",
    kind: "member",
    name: "Ada Lovelace",
    imageUrl: undefined,
    imageSrcset: undefined,
    href: "/people/member-ada",
  };
  const conversation: ReintersectPostData = {
    id: "post_1",
    title: titleDoc("Reference primitive"),
    content: titleDoc("Where the build plan for links, chips and blocks lives."),
    createdAt,
    replyCount: 4,
    currentDecisionId: null,
    href: "/circles/product/conversation/post_1",
    circle,
    author: ada,
  };
  const agentConversation: ReintersectPostData = {
    ...conversation,
    author: {
      id: CIRCLE_AGENT_ACTOR_ID,
      kind: "agent",
      name: m.common_labels_reintersect(),
      imageUrl: undefined,
      imageSrcset: undefined,
      href: undefined,
    },
  };
  const derivedConversation: ReintersectPostData = {
    ...agentConversation,
    id: "post_4",
    title: { type: "doc", content: [{ type: "paragraph" }] },
    aiGeneratedTitle: "Weekly planning call moved to Tuesday at 10am",
    href: "/circles/product/conversation/post_4",
  };
  const slackPeerConversation: ReintersectPostData = {
    ...conversation,
    id: "post_2",
    href: "/circles/product/conversation/post_2",
    author: {
      id: "actor-aaron",
      kind: "external",
      name: "Aaron Boodman",
      imageUrl:
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Ccircle cx='20' cy='20' r='20' fill='%2371717a'/%3E%3C/svg%3E",
      imageSrcset: undefined,
      href: undefined,
    },
  };
  const reintersectPeerConversation: ReintersectPostData = {
    ...conversation,
    id: "post_3",
    href: "/circles/product/conversation/post_3",
    author: {
      id: "actor-wile",
      kind: "external",
      name: "Wile Coyote",
      imageUrl: undefined,
      imageSrcset: undefined,
      href: undefined,
    },
  };
  const decision: ReintersectDecisionData = {
    id: "decision_1",
    postId: "post_1",
    titleText: "Ship the reference primitive",
    document: titleDoc("Ship chips first, blocks behind the paste menu."),
    createdAt,
    href: "/circles/product/conversation/post_1#decision-decision_1",
    post: { title: titleDoc("Reference primitive"), currentDecisionId: "decision_1", circle },
    participants: [
      {
        role: "participant",
        memberId: "member-ada",
        member: { id: "member-ada", name: "Ada Lovelace", imageUrl: undefined },
      },
      { role: "participant", memberId: "member-grace", member: null },
    ],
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
  const endedCall: ReintersectCallData = {
    id: "call_1",
    postId: "post_1",
    teamId: "circle_1",
    status: "ended",
    title: "Pricing review",
    postTitle: titleDoc("Reference primitive"),
    startedAt: createdAt,
    scheduledFor: null,
    durationSeconds: 1860,
    summary: callSummary,
    liveHeadline: null,
    recapTranscriptVersion: 1,
    href: "/circles/product/conversation/post_1/call/call_1/summary",
    circle,
  };
  const liveCall: ReintersectCallData = {
    ...endedCall,
    status: "live",
    durationSeconds: null,
    summary: null,
    liveHeadline: "Deciding whether the importer ships behind a flag",
    href: "/circles/product/conversation/post_1/call/call_1",
  };
  const untitledCall: ReintersectCallData = { ...endedCall, title: null, summary: null };
  const momentCallDetails: ReintersectReferenceDetails = {
    ...callDetails,
    url: `${callDetails.url}?segment=12`,
  };
  const messageCallDetails: ReintersectReferenceDetails = {
    ...callDetails,
    url: `${callDetails.url}?pane=chat&message=msg_1`,
  };
  const agentChat: ReintersectConversationData = {
    title: "Plan the link cards",
    ownerName: "Ada Lovelace",
    messageCount: 12,
    lastMessageAt: createdAt,
    href: "/agents/conversation_1",
  };
</script>

<Story
  name="Loading"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: undefined, complete: false }}
/>
<Story
  name="Conversation"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: { post: conversation } }}
/>
<Story
  name="Conversation by the agent"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: { post: agentConversation } }}
/>
<Story
  name="Conversation derived from chat"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: { post: derivedConversation } }}
/>
<Story
  name="Conversation by a Slack peer"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: { post: slackPeerConversation } }}
/>
<Story
  name="Conversation by a connected workspace"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: { post: reintersectPeerConversation } }}
/>
<Story name="Decision" args={{ reintersect: REINTERSECT_DECISION_DETAILS, data: { decision } }} />
<Story
  name="Agent chat"
  args={{ reintersect: REINTERSECT_AGENT_CHAT_DETAILS, data: { conversation: agentChat } }}
/>
<Story
  name="Private conversation"
  args={{ reintersect: REINTERSECT_CONVERSATION_DETAILS, data: undefined }}
/>
<Story
  name="Private agent chat"
  args={{ reintersect: REINTERSECT_AGENT_CHAT_DETAILS, data: undefined }}
/>
<Story name="Call loading" args={{ reintersect: callDetails, data: undefined, complete: false }} />
<Story name="Ended call" args={{ reintersect: callDetails, data: { call: endedCall } }} />
<Story name="Live call" args={{ reintersect: callDetails, data: { call: liveCall } }} />
<Story
  name="Untitled call without a recap"
  args={{ reintersect: callDetails, data: { call: untitledCall } }}
/>
<Story name="Private call" args={{ reintersect: callDetails, data: undefined }} />
<Story
  name="Ended call at a moment"
  args={{
    reintersect: momentCallDetails,
    data: {
      call: {
        ...endedCall,
        href: "/circles/product/conversation/post_1/call/call_1/summary?segment=12",
      },
      callMoment: { startMs: 872_000 },
    },
  }}
/>
<Story
  name="Ended call at a chat message"
  args={{
    reintersect: messageCallDetails,
    data: {
      call: {
        ...endedCall,
        href: "/circles/product/conversation/post_1/call/call_1/summary?message=msg_1",
      },
    },
  }}
/>
<Story
  name="Story"
  args={{ reintersect: REINTERSECT_STORY_DETAILS, data: { story: REINTERSECT_STORY } }}
/>
<Story
  name="Story waiting on someone"
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: { story: REINTERSECT_STORY_WAITING, people: [REINTERSECT_PERSON, REINTERSECT_ADA] },
  }}
/>
<Story
  name="Story waiting on outside people"
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: {
      story: REINTERSECT_STORY_WAITING_OUTSIDE,
      waitingPeople: [REINTERSECT_DANA, REINTERSECT_SAM],
    },
  }}
/>
<Story
  name="Story probably waiting on an outside person"
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: { story: REINTERSECT_STORY_WAITING_PROBABLE, waitingPeople: [REINTERSECT_SAM] },
  }}
/>
<Story
  name="Story waiting on someone and an outside person"
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: {
      story: REINTERSECT_STORY_WAITING_MIXED,
      people: [REINTERSECT_PERSON],
      waitingPeople: [REINTERSECT_DANA],
    },
  }}
/>
<Story
  name="Story whose outside people aren't readable"
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: { story: REINTERSECT_STORY_WAITING_OUTSIDE },
  }}
/>
<Story
  name="Story with a long title"
  args={{ reintersect: REINTERSECT_STORY_DETAILS, data: { story: REINTERSECT_STORY_LONG } }}
/>
<Story
  name="Dismissed story"
  args={{ reintersect: REINTERSECT_STORY_DETAILS, data: { story: REINTERSECT_STORY_DISMISSED } }}
/>
<Story
  name="Merged story"
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: { stories: [REINTERSECT_STORY_MERGED, REINTERSECT_STORY_MOVED_TO] },
  }}
/>
<Story name="Private story" args={{ reintersect: REINTERSECT_STORY_DETAILS, data: undefined }} />
<Story
  name="Person"
  args={{ reintersect: REINTERSECT_PERSON_DETAILS, data: { people: [REINTERSECT_PERSON] } }}
/>
<Story
  name="Unavailable person"
  args={{ reintersect: REINTERSECT_PERSON_DETAILS, data: undefined }}
/>
<Story
  name="Circle"
  args={{ reintersect: REINTERSECT_CIRCLE_DETAILS, data: { circle: REINTERSECT_CIRCLE } }}
/>
<Story
  name="External circle"
  args={{
    reintersect: REINTERSECT_CIRCLE_EXTERNAL_DETAILS,
    data: { circle: REINTERSECT_CIRCLE_EXTERNAL },
  }}
/>
<Story name="Private circle" args={{ reintersect: REINTERSECT_CIRCLE_DETAILS, data: undefined }} />
<Story
  name="Story light"
  parameters={{ darkMode: { current: "light" } }}
  args={{
    reintersect: REINTERSECT_STORY_DETAILS,
    data: { story: REINTERSECT_STORY_WAITING, people: [REINTERSECT_PERSON, REINTERSECT_ADA] },
  }}
/>
