import { describe, expect, it } from "@effect/vitest";
import { homeBriefSourceRowsOf } from "#queries/homeBriefSources";

const DOC = { type: "doc" };

describe("homeBriefSourceRowsOf", () => {
  it("turns circle messages into message rows, oldest first", () => {
    const rows = homeBriefSourceRowsOf({
      agentMessages: [],
      messages: [
        { id: "m-2", createdAt: 2000, content: DOC, author: { memberId: null } },
        { id: "m-1", createdAt: 1000, content: DOC, author: { memberId: "ada" } },
      ],
    });

    expect(rows).toMatchObject([
      { kind: "message", id: "m-1", at: 1000, authorMemberId: "ada", content: DOC },
      { kind: "message", id: "m-2", at: 2000, authorMemberId: null },
    ]);
    expect(rows[0]?.row).toMatchObject({ id: "m-1" });
  });

  it("turns agent chat events into the person's message and the agent's reply", () => {
    const rows = homeBriefSourceRowsOf({
      messages: [],
      agentMessages: [
        {
          id: "e-2",
          conversation: { conversationType: "claudeCode" },
          assistantMessage: {
            createdAt: 2000,
            transcriptSummary: {
              lastText: "I changed six files.",
              outcome: { kind: "complete", sentence: "Chunked imports are in a draft PR." },
            },
          },
        },
        {
          id: "e-1",
          conversation: { conversationType: "claudeCode" },
          userMessage: { authorId: "theo", content: DOC, createdAt: 1000 },
        },
        { id: "e-3", conversation: { conversationType: "claudeCode" } },
      ],
    });

    expect(rows).toMatchObject([
      { kind: "userMessage", id: "e-1", at: 1000, authorMemberId: "theo", content: DOC },
      {
        kind: "agentReply",
        id: "e-2",
        at: 2000,
        agentKind: "claudeCode",
        text: "Chunked imports are in a draft PR.",
        outcome: "complete",
      },
    ]);
  });

  it("uses the reply's last text when there is no outcome, and null when it has none yet", () => {
    const rows = homeBriefSourceRowsOf({
      messages: [],
      agentMessages: [
        { id: "e-1", assistantMessage: { createdAt: 1000, transcriptSummary: { lastText: "Hi" } } },
        { id: "e-2", assistantMessage: { createdAt: 2000, transcriptSummary: null } },
      ],
    });

    expect(rows).toMatchObject([
      { kind: "agentReply", text: "Hi", outcome: null, agentKind: null },
      { kind: "agentReply", text: null, outcome: null },
    ]);
  });
});
