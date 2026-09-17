import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type { MemoryBenchmarkCase } from "#evals/memory/bench/types";
import { describe, expect, it } from "@effect/vitest";
import {
  buildMemoryBenchSource,
  memoryBenchSessionWindows,
  memoryBenchWindowText,
} from "#evals/memory/bench/ingest/source";
import { MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

const SESSION_ONE = new Date("2026-05-01T09:00:00.000Z");
const SESSION_TWO = new Date("2026-06-02T09:00:00.000Z");

const benchCase: MemoryBenchmarkCase = {
  benchmark: "locomo",
  caseId: "conv-1",
  baseCaseId: null,
  addedSessionIds: [],
  circles: [],
  people: [
    { handle: "m1", name: "Caroline", role: "person" },
    { handle: "m2", name: "Melanie", role: "person" },
    { handle: "a1", name: "Assistant", role: "agent" },
  ],
  sessions: [
    {
      id: "session-1",
      date: SESSION_ONE,
      turns: [
        { id: "D1:1", speaker: "m1", text: "I adopted a greyhound called Pixel." },
        { id: "D1:2", speaker: "a1", text: "Congratulations on Pixel." },
      ],
    },
    {
      id: "session-2",
      date: SESSION_TWO,
      turns: [{ id: "D2:1", speaker: "m2", text: "Pixel ran the coastal trail with me." }],
    },
  ],
  questions: [],
};

const scratch: MemoryBenchScratch = {
  organizationId: "org-1",
  subject: { memberId: "member-m1", orgId: "org-1", userId: "user-m1" },
  memberIdByHandle: new Map([
    ["m1", "member-m1"],
    ["m2", "member-m2"],
  ]),
  userIdByHandle: new Map([
    ["m1", "user-m1"],
    ["m2", "user-m2"],
  ]),
  sessionConversationIds: new Map([
    ["session-1", "conversation-1"],
    ["session-2", "conversation-2"],
  ]),
  teamIdByHandle: new Map(),
  turnMessageIds: new Map([
    ["session-1:D1:1", "message-1"],
    ["session-2:D2:1", "message-2"],
  ]),
};

const [sessionOne, sessionTwo] = benchCase.sessions;

describe("buildMemoryBenchSource", () => {
  it("registers every person and keeps the agent turn unattributed", () => {
    const source = buildMemoryBenchSource({
      benchCase,
      existingMemories: [],
      memoryIds: [],
      priorSession: null,
      scratch,
      session: sessionOne,
    });

    expect(source.mode).toStrictEqual({ personalExtraction: true, sourceKind: "agent_chat" });
    expect(source.currentDate).toBe("2026-05-01");
    expect(source.people).toStrictEqual([
      { handle: "m1", name: "Caroline", isOwner: true },
      { handle: "m2", name: "Melanie", isOwner: true },
    ]);
    expect(source.priorMessages).toHaveLength(0);
    expect(
      source.newMessages.map((message) => [message.handle, message.from, message.role]),
    ).toStrictEqual([
      ["s1", "m1", "person"],
      ["s2", null, "agent"],
    ]);
    expect(source.newMessages[1]?.servingRequestOf).toBe("m1");
    expect(source.identities.messageIds).toStrictEqual([
      {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation-1",
        messageId: "message-1",
        eventId: null,
        authorMemberId: "member-m1",
      },
      {
        handle: "s2",
        kind: "agentConversation",
        conversationId: "conversation-1",
        messageId: null,
        eventId: null,
        authorMemberId: null,
      },
    ]);
  });

  it("carries the prior session as clipped prior messages", () => {
    const source = buildMemoryBenchSource({
      benchCase,
      existingMemories: [],
      memoryIds: [],
      priorSession: sessionOne,
      scratch,
      session: sessionTwo,
    });

    expect(source.priorMessages.map((message) => [message.handle, message.role])).toStrictEqual([
      ["p1", "person"],
      ["p2", "agent"],
    ]);
    expect(source.priorMessages[0]?.observedOn).toBe(SESSION_ONE.toISOString());
    expect(source.newMessages.map((message) => message.from)).toStrictEqual(["m2"]);
  });
});

describe("memoryBenchSessionWindows", () => {
  it("keeps a short session as one window", () => {
    expect(memoryBenchSessionWindows(sessionOne)).toHaveLength(1);
    expect(memoryBenchWindowText(sessionOne)).toBe(
      "m1: I adopted a greyhound called Pixel.\na1: Congratulations on Pixel.",
    );
  });

  it("splits a session that exceeds the production window cap", () => {
    const filler = "x".repeat(Math.round(MEMORY_WINDOW_MAX_CHARS * 0.6));
    const windows = memoryBenchSessionWindows({
      ...sessionOne,
      turns: [
        { id: "D1:1", speaker: "m1", text: filler },
        { id: "D1:2", speaker: "m2", text: filler },
        { id: "D1:3", speaker: "m1", text: filler },
      ],
    });

    expect(windows).toHaveLength(3);
    expect(windows.map((window) => window.id)).toStrictEqual([
      "session-1",
      "session-1",
      "session-1",
    ]);
    expect(windows.every((window) => window.date === SESSION_ONE)).toBe(true);
  });

  it("clips a single turn above the window cap", () => {
    const [window] = memoryBenchSessionWindows({
      ...sessionOne,
      turns: [{ id: "D1:1", speaker: "m1", text: "y".repeat(MEMORY_WINDOW_MAX_CHARS * 2) }],
    });

    expect(memoryBenchWindowText(window).length).toBeLessThanOrEqual(MEMORY_WINDOW_MAX_CHARS + 8);
  });
});
