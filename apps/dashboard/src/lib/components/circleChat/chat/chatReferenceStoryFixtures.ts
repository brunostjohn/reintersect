import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import { linearIssueRef } from "@reintersect/effect/schema";
import { makeReferenceBlockNode } from "@reintersect/tiptap/isomorphic";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { at, message, STORY_LABELS, STORY_PEOPLE } from "./chatStoryFixtures";

export type ChatReferenceWhyState = "ready" | "loading" | "error";

const ISSUE_IDENTIFIER = "REI-482";

const ISSUE_URL = "https://linear.app/reintersect/issue/REI-482/retry-digest-jobs-once";

export const STORY_REFERENCED_ISSUE: ExternalReferenceDetails = {
  provider: "linear",
  identifier: ISSUE_IDENTIFIER,
  url: ISSUE_URL,
  title: "Retry digest jobs once after a deploy",
  description: null,
  status: "In Progress",
  assignee: "Theo",
  priority: "High",
  project: "Digest reliability",
  statusType: "started",
  statusColor: "#f2c94c",
  priorityValue: 2,
  teamName: "Platform",
  updatedAt: "2026-10-09T14:12:00.000Z",
};

export const STORY_BLOCK_MESSAGE: ChatMessageRow = message({
  id: "ada-shares-issue",
  author: STORY_PEOPLE.ADA,
  minutes: 6,
  conversation: STORY_LABELS.VENDOR,
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "This is the one Kai asked about this morning." }],
      },
      makeReferenceBlockNode({
        provider: "linear",
        identifier: ISSUE_IDENTIFIER,
        url: ISSUE_URL,
        title: "Retry digest jobs once after a deploy",
      }),
    ],
  },
});

export const STORY_LEAD_MESSAGE: ChatMessageRow = message({
  id: "kai-digest-stall",
  author: STORY_PEOPLE.KAI,
  minutes: 9,
  conversation: STORY_LABELS.VENDOR,
  text: ["The digest went out twice again after last night's deploy. Is anyone on it?"],
});

const READY_WHY = {
  id: "why-ada-shares-issue",
  hostKey: STORY_BLOCK_MESSAGE.messageId,
  externalRef: linearIssueRef(ISSUE_IDENTIFIER),
  commentId: STORY_BLOCK_MESSAGE.messageId,
  postId: null,
  status: "ready",
  line: "Covers Kai's double digests: Theo is making each job run once even when a deploy restarts the workers.",
  quote: null,
  updatedAt: at(5),
};

const WHY_VIEWS: Record<ChatReferenceWhyState, StoryZeroView> = {
  ready: { current: [READY_WHY], details: COMPLETE },
  loading: { current: undefined, details: UNKNOWN },
  error: { current: undefined, details: ERRORED },
};

export const chatReferenceWhyView = (state: ChatReferenceWhyState) => WHY_VIEWS[state];

export const resolveStoryReference = () => Promise.resolve(STORY_REFERENCED_ISSUE);
