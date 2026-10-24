import type { AgentMessage } from "#ai/agentMessages/index";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { memberActorRow } from "#testFixtures/actors";
import { resolveReply } from "./conversationReplies";

const ARRIVED_AT = new Date("2026-10-12T09:00:00.000Z");

const SAID_AT = new Date("2026-10-05T14:00:00.000Z");

const replyRow = (saidAt: Date | null) => ({
  id: "reply-1",
  postId: "conversation-1",
  repliesToId: null,
  replyToMessageId: "chat-1",
  streamEntry: null,
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Friday works for me" }] }],
  },
  attachments: [],
  createdAt: ARRIVED_AT,
  saidAt,
  editedAt: null,
  author: memberActorRow({ id: "member-ada", user: { firstName: "Ada", lastName: "Lovelace" } }),
});

const RENDERED: AgentMessage = {
  id: "reply-1",
  header: "### Ada Lovelace (member) at 2026-10-12T09:00:00.000Z (reply-1)",
  body: 'Friday works for me\n\n<Poll id="poll-1" choice="single">\nWhich day?\n- Friday (2 votes: Ada, Bo)\n</Poll>',
  truncated: false,
  reactions: [],
  reactionsLine: Option.none(),
  notes: [],
  replyTo: Option.some({ id: "chat-1", authorName: "Bo", excerpt: "When do we ship?" }),
  text: "",
};

const resolved = (saidAt: Date | null) =>
  resolveReply({
    postId: "conversation-1",
    reply: replyRow(saidAt),
    rendered: RENDERED,
    teamSlug: "launch",
  });

describe("resolveReply", () => {
  it("tells the agent when a reply moved in from a DM was said", () => {
    expect(resolved(SAID_AT).createdAt).toStrictEqual(SAID_AT);
  });

  it("keeps the sent time for every other reply", () => {
    expect(resolved(null).createdAt).toStrictEqual(ARRIVED_AT);
  });

  it("fills the text and the inline reply target from the rendered message", () => {
    expect(resolved(null)).toMatchObject({
      content: RENDERED.body,
      replyTo: { messageId: "chat-1", authorName: "Bo", excerpt: "When do we ship?" },
    });
  });
});
