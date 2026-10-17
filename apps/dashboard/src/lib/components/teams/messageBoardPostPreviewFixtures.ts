import type { CirclePost } from "./types";
import { deterministicUlid } from "@reintersect/database/ulid";
import { postCountsFixture } from "$lib/story/turnStateFixtures";

export const CREATED_AT = Date.UTC(2026, 8, 24, 12);
export const POST_EVENT_ID = deterministicUlid(CREATED_AT, "post");
export const REPLY_EVENT_ID = deterministicUlid(CREATED_AT + 60_000, "reply");
export const PREVIOUS_VISIT_ID = deterministicUlid(CREATED_AT - 60_000, "visit");
export const POST = {
  id: "post-preview-story",
  teamId: "team-story",
  authorId: "member-story",
  author: { user: { firstName: "Ada", name: "Ada Lovelace", image: null } },
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
  title: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "A faster return to your circle" }] },
    ],
  },
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "The same cached posts stay available between visits." }],
      },
    ],
  },
  ...postCountsFixture({ id: "post-preview-story" }),
  reactions: [],
  currentDecision: null,
  subscribers: null,
  memberAgentConversations: [],
  activity: [
    {
      id: POST_EVENT_ID,
      createdAt: CREATED_AT,
      teamId: "team-story",
      postId: "post-preview-story",
      replyId: null,
      actorMemberId: "member-story",
    },
  ],
} as unknown as CirclePost;
