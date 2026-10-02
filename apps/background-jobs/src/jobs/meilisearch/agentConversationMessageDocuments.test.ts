import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { Array, Effect, Layer, pipe } from "effect";
import { vi } from "vitest";
import { harnessFixtureMessage } from "#ai/harness/harnessFixtureMessage";
import { loadAgentConversationMessageDocuments } from "./agentConversationMessageDocuments";

const CREATED_AT = new Date("2026-09-10T08:00:00.000Z");

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const CONVERSATION = {
  assistantMessages: [
    {
      createdAt: new Date("2026-09-10T08:01:00.000Z"),
      id: "assistant-1",
      segments: [{ part: { type: "text", text: "The replica is caught up." } }],
    },
  ],
  deletedAt: null,
  id: "conversation-1",
  memberId: "member-owner",
  organizationId: "org-1",
  sharedWithCircles: [{ teamId: "circle-1" }],
  sharedWithMembers: [{ memberId: "member-shared" }],
  title: "Replica lag",
  userMessages: [
    {
      authorId: "member-owner",
      content: paragraph("How far behind is the replica?"),
      createdAt: CREATED_AT,
      id: "user-1",
    },
  ],
};

const makePrismaLayer = (conversation: unknown) =>
  Layer.succeed(PrismaService, {
    memberAgentConversation: { findUnique: vi.fn(() => Effect.succeed(conversation)) },
  } as never);

const HARNESS_REPLIES = [
  {
    name: "claudeTurn",
    indexed: [
      "Grep is not in my loaded tool list, so I'll check for it.",
      "No dedicated search tool is available, so I'll use `grep` through Bash instead.",
      "I created `spike-notes.md` with `alpha`",
    ],
    hidden: ["GNU/Linux", "drwxr-xr-x", "structuredPatch", "WebSearch", "The tool result suggests"],
  },
  {
    name: "codexTurn",
    indexed: ["Created, read, listed, edited, and searched `spike-notes.md`."],
    hidden: ["GNU/Linux", "Wall time", "./spike-notes.md:beta", "Planning sequential tool calls"],
  },
] as const;

const documentsForReply = (parts: ReadonlyArray<TranscriptPart>) => {
  const { segments } = transcriptRows({
    conversationId: "conversation-1",
    parentEvent: { id: "event-1", sortPath: "event-1" },
    message: { id: "assistant-1", parts },
    settled: true,
  });
  const textSegments = pipe(
    segments,
    Array.filter(({ kind }) => kind === "text"),
    Array.map(({ part }) => ({ part })),
  );

  return loadAgentConversationMessageDocuments("conversation-1").pipe(
    Effect.provide(
      makePrismaLayer({
        ...CONVERSATION,
        assistantMessages: [{ ...CONVERSATION.assistantMessages[0], segments: textSegments }],
      }),
    ),
  );
};

describe("loadAgentConversationMessageDocuments", () => {
  it.effect("derives one document per person and agent message", () =>
    Effect.gen(function* () {
      const documents = yield* loadAgentConversationMessageDocuments("conversation-1");

      expect(documents).toEqual([
        {
          id: "agent_user-1",
          orgId: "org-1",
          conversationKind: "agent",
          conversationId: "conversation-1",
          memberIds: ["member-owner", "member-shared"],
          circleIds: ["circle-1"],
          authorMemberId: "member-owner",
          role: "person",
          text: "How far behind is the replica?",
          createdAt: Math.floor(CREATED_AT.getTime() / 1000),
          title: "Replica lag",
          parentReplyId: null,
        },
        {
          id: "agent_assistant-1",
          orgId: "org-1",
          conversationKind: "agent",
          conversationId: "conversation-1",
          memberIds: ["member-owner", "member-shared"],
          circleIds: ["circle-1"],
          authorMemberId: null,
          role: "agent",
          text: "The replica is caught up.",
          createdAt: Math.floor(new Date("2026-09-10T08:01:00.000Z").getTime() / 1000),
          title: "Replica lag",
          parentReplyId: null,
        },
      ]);
    }).pipe(Effect.provide(makePrismaLayer(CONVERSATION))),
  );

  it.effect("indexes an untitled conversation with an empty title", () =>
    Effect.gen(function* () {
      const documents = yield* loadAgentConversationMessageDocuments("conversation-1");

      expect(documents.map(({ title }) => title)).toEqual(["", ""]);
    }).pipe(Effect.provide(makePrismaLayer({ ...CONVERSATION, title: null }))),
  );

  it.effect("skips a message whose indexable text is empty", () =>
    Effect.gen(function* () {
      const documents = yield* loadAgentConversationMessageDocuments("conversation-1");

      expect(documents.map(({ id }) => id)).toEqual(["agent_assistant-1"]);
    }).pipe(
      Effect.provide(
        makePrismaLayer({
          ...CONVERSATION,
          userMessages: [{ ...CONVERSATION.userMessages[0], content: paragraph("   ") }],
        }),
      ),
    ),
  );

  it.effect("returns no documents for a deleted conversation", () =>
    Effect.gen(function* () {
      expect(yield* loadAgentConversationMessageDocuments("conversation-1")).toEqual([]);
    }).pipe(Effect.provide(makePrismaLayer({ ...CONVERSATION, deletedAt: CREATED_AT }))),
  );

  it.effect("returns no documents for a missing conversation", () =>
    Effect.gen(function* () {
      expect(yield* loadAgentConversationMessageDocuments("conversation-1")).toEqual([]);
    }).pipe(Effect.provide(makePrismaLayer(null))),
  );
});

describe("loadAgentConversationMessageDocuments on Claude Code and Codex replies", () => {
  it.effect.each(HARNESS_REPLIES)(
    "indexes the $name reply's text and none of its tool work",
    ({ name, indexed, hidden }) =>
      Effect.gen(function* () {
        const { parts } = yield* harnessFixtureMessage(name);
        const documents = yield* documentsForReply(parts);
        const replies = documents.filter(({ role }) => role === "agent");
        const text = replies[0]?.text ?? "";

        expect(replies).toHaveLength(1);
        expect(replies[0]).toMatchObject({ id: "agent_assistant-1", authorMemberId: null });
        expect(text.startsWith(indexed[0])).toBe(true);
        expect(indexed.filter((line) => !text.includes(line))).toEqual([]);
        expect(hidden.filter((line) => text.includes(line))).toEqual([]);
      }),
  );

  it.effect.each(["claudeActivity", "claudeQuestion"] as const)(
    "indexes only the person's message beside a %s reply that is all tool work",
    (name) =>
      Effect.gen(function* () {
        const { parts } = yield* harnessFixtureMessage(name);
        const documents = yield* documentsForReply(parts);

        expect(documents.map(({ id }) => id)).toEqual(["agent_user-1"]);
      }),
  );

  it.effect("indexes the text beside a stored compaction or unknown part without failing", () =>
    Effect.gen(function* () {
      const documents = yield* documentsForReply([
        { type: "step-start" },
        {
          type: "dynamic-tool",
          toolName: "compaction",
          toolCallId: "compaction-1",
          state: "output-available",
          input: {},
          output: { summary: "The member is migrating the billing tables." },
        },
        { type: "raw", rawValue: { type: "system", subtype: "init" } } as never,
        { type: "text", text: "Picked up where we left off." },
      ]);

      expect(documents.find(({ role }) => role === "agent")?.text).toBe(
        "Picked up where we left off.",
      );
    }),
  );
});
