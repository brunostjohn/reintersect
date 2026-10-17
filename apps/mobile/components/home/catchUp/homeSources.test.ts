/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { JSONContent } from "@tiptap/core";
import type { HomeSourceInput } from "./homeSources";
import { homeSourceViewOf } from "./homeSources";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("./jestMocks").homeEffectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);

const plainTextDoc = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const CONTEXT = { viewerId: "member-kai", circle: null };

const ADA = { id: "member-ada", user: { firstName: "Ada", lastName: "Byrne", image: null } };

const BACKEND = { id: "team-backend", slug: "backend" };

const circleMessage = (place: Extract<HomeSourceInput, { kind: "message" }>["row"]) =>
  ({
    kind: "message",
    id: "message-1",
    at: 10,
    authorMemberId: ADA.id,
    content: plainTextDoc("Fieldwork times out at 10s."),
    row: { author: { id: "actor-ada", kind: "member", member: ADA }, ...place },
  }) satisfies HomeSourceInput;

const promptRow: HomeSourceInput = {
  kind: "userMessage",
  id: "event-1",
  at: 12,
  authorMemberId: ADA.id,
  content: plainTextDoc("Can imports be split?"),
  row: { conversationId: "chat-1", userMessageId: "prompt-1", userMessage: { author: ADA } },
};

describe("homeSourceViewOf", () => {
  it("shows a circle message with its author's face, first name and plain text", () => {
    expect(homeSourceViewOf(circleMessage({ team: BACKEND }), CONTEXT)).toMatchObject({
      id: "message-1",
      at: 10,
      face: { kind: "actor" },
      name: "Ada",
      text: "Fieldwork times out at 10s.",
      machine: false,
      failed: false,
    });
  });

  it("shows Reintersect's own circle message as an agent, never as a person", () => {
    const row: HomeSourceInput = {
      kind: "message",
      id: "message-2",
      at: 11,
      authorMemberId: null,
      content: plainTextDoc("Here is what changed."),
      row: { author: { id: "actor-reintersect", kind: "agent" } },
    };

    expect(homeSourceViewOf(row, CONTEXT)).toMatchObject({
      face: { kind: "agent", agentKind: "reintersect" },
      machine: true,
    });
  });

  it("shows the person's side of an agent chat", () => {
    expect(homeSourceViewOf(promptRow, CONTEXT)).toMatchObject({
      face: { kind: "actor" },
      name: "Ada",
      text: "Can imports be split?",
      machine: false,
    });
  });

  it("names the agent on its reply and marks a failed run", () => {
    const row: HomeSourceInput = {
      kind: "agentReply",
      id: "event-2",
      at: 13,
      agentKind: "codex",
      text: null,
      outcome: "failed",
      row: { conversationId: "chat-1", assistantMessageId: "reply-1" },
    };

    expect(homeSourceViewOf(row, CONTEXT)).toStrictEqual({
      id: "event-2",
      at: 13,
      face: { kind: "agent", agentKind: "codex" },
      name: "Codex",
      text: "",
      machine: true,
      failed: true,
      href: "/agents/chat-1#agent-reply-1",
    });
  });
});

describe("homeSourceViewOf links", () => {
  it("opens the circle chat at a message that is in the chat", () => {
    const row = circleMessage({ postId: "post-1", team: BACKEND, streamEntry: { id: "entry-1" } });

    expect(homeSourceViewOf(row, CONTEXT).href).toBe("/circles/backend#chat-message-1");
  });

  it("opens the conversation at the reply when the message only lives in its pane", () => {
    const reply = circleMessage({ postId: "post-1", team: BACKEND, streamEntry: null });
    const nested = circleMessage({ postId: "post-1", team: BACKEND, repliesToId: "message-0" });

    expect(homeSourceViewOf(reply, CONTEXT).href).toBe(
      "/circles/backend/conversation/post-1#reply-message-1",
    );
    expect(homeSourceViewOf(nested, CONTEXT).href).toBe(
      "/circles/backend/conversation/post-1#reply-message-0-subreply-message-1",
    );
  });

  it("falls back to the line's circle, and has no link when no circle is known", () => {
    const row = circleMessage({ postId: "post-1", streamEntry: { id: "entry-1" } });
    const circle = { id: "team-product", slug: "product" };

    expect(homeSourceViewOf(row, { ...CONTEXT, circle }).href).toBe(
      "/circles/product#chat-message-1",
    );
    expect(homeSourceViewOf(row, CONTEXT).href).toBeNull();
  });

  it("opens the agent chat at the person's message, or at the chat when the id is missing", () => {
    expect(homeSourceViewOf(promptRow, CONTEXT).href).toBe("/agents/chat-1#agent-prompt-1");
    expect(
      homeSourceViewOf(
        { ...promptRow, row: { conversationId: "chat-1", userMessageId: null } },
        CONTEXT,
      ).href,
    ).toBe("/agents/chat-1");
  });
});
