import type { StoryReadFacts } from "#stories/write/loopTypes";
import { describe, expect, it } from "@effect/vitest";
import { HashMap, Option } from "effect";
import { evidenceContent, NO_READ_CONTENT } from "#stories/write/discordContent";
import { memoryContent } from "#stories/write/readMemories";
import {
  conversationListContent,
  EMPTY_READ_FACTS,
  searchContent,
} from "#stories/write/readRecords";
import { circleChatContent, conversationReadContent } from "#stories/write/readThreads";
import { evidence, utc } from "#stories/write/testFixtures";

const memorySource: StoryReadFacts = {
  kind: "message",
  provenance: { kind: "reply", ref: "reply_memory", quote: null },
  gate: null,
  at: utc("2026-10-20T09:00:00.000Z"),
  authorMemberId: "member_a",
  sourceKey: "conv:post_memory",
  phase: null,
};

describe("evidenceContent", () => {
  it("names the conversations, messages and Decisions behind the evidence", () => {
    expect(
      evidenceContent([
        evidence("e1", { provenance: { kind: "post", ref: "post_opening", quote: null } }),
        evidence("e2", {
          provenance: { kind: "reply", ref: "reply_1", quote: null },
          sourceKey: "conv:post_thread",
        }),
        evidence("e3", {
          provenance: { kind: "chat_message", ref: "chat_1", quote: null },
          sourceKey: "chat_message:chat_1",
        }),
        evidence("e4", {
          kind: "decision",
          provenance: { kind: "decision", ref: "decision_1", quote: null },
          sourceKey: "decision:decision_1",
        }),
        evidence("e5", {
          kind: "agentAnswer",
          provenance: { kind: "agent_message", ref: "answer_1", quote: null },
          sourceKey: "agent:chat_9",
        }),
      ]),
    ).toStrictEqual({
      postIds: ["post_opening", "post_1", "post_thread"],
      messageIds: ["reply_1", "chat_1"],
      decisionIds: ["decision_1"],
    });
  });
});

describe("read content", () => {
  it("names the conversations and messages a search shows", () => {
    expect(
      searchContent({
        facts: EMPTY_READ_FACTS,
        output: {
          results: [
            { kind: "conversation", id: "post_1", circle: { id: "c" }, excerpt: "x" },
            {
              kind: "reply",
              id: "reply_1",
              circle: { id: "c" },
              excerpt: "x",
              conversationId: "post_2",
            },
            { kind: "chatMessage", messageId: "chat_1", circle: { id: "c" }, excerpt: "x" },
            {
              kind: "decision",
              id: "decision_1",
              circle: { id: "c" },
              title: "Ship",
              excerpt: "x",
              conversationId: "post_3",
            },
            { kind: "person", id: "member_b" },
          ],
        },
      }),
    ).toStrictEqual({
      postIds: ["post_1", "post_2", "post_3"],
      messageIds: ["reply_1", "chat_1"],
      decisionIds: [],
    });
  });

  it("names the conversation a read opens, but not an agent chat", () => {
    const read = { title: "Launch", content: "", messages: [], decision: null, card: null };

    expect(
      conversationReadContent({
        facts: EMPTY_READ_FACTS,
        output: { ...read, id: "post_1", kind: "post" },
      }),
    ).toStrictEqual({ ...NO_READ_CONTENT, postIds: ["post_1"] });
    expect(
      conversationReadContent({
        facts: EMPTY_READ_FACTS,
        output: { ...read, id: "chat_1", kind: "agent" },
      }),
    ).toStrictEqual(NO_READ_CONTENT);
    expect(
      conversationListContent({
        facts: EMPTY_READ_FACTS,
        output: {
          conversations: [
            { id: "post_1", title: "Launch", summary: null, circle: { id: "c" }, card: null },
          ],
        },
      }),
    ).toStrictEqual({ ...NO_READ_CONTENT, postIds: ["post_1"] });
  });

  it("names the chat messages a circle chat read shows", () => {
    expect(
      circleChatContent({
        facts: EMPTY_READ_FACTS,
        output: {
          circle: { id: "c" },
          entries: [
            { kind: "message", id: "chat_1", text: "Hi." },
            { kind: "call", id: "call_1" },
          ],
        },
      }),
    ).toStrictEqual({ ...NO_READ_CONTENT, messageIds: ["chat_1"] });
  });

  it("names the sources of the memories a read shows", () => {
    expect(
      memoryContent({
        facts: {
          ...EMPTY_READ_FACTS,
          memories: HashMap.fromIterable([
            ["memory_1", { scopeGate: null, source: Option.some(memorySource) }],
          ]),
        },
        output: { facts: [{ memoryId: "memory_1", text: "Ana owns the launch." }], relations: [] },
      }),
    ).toStrictEqual({
      postIds: ["post_memory"],
      messageIds: ["reply_memory"],
      decisionIds: [],
    });
  });
});
