import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { buildCompactionTranscript } from "./transcript";

const messages: ModelMessage[] = [
  { role: "user", content: "Sort my inbox" },
  {
    role: "assistant",
    content: [
      { type: "reasoning", text: "thinking hard" },
      { type: "text", text: "On it." },
      { type: "tool-call", toolCallId: "call-1", toolName: "listMail", input: { folder: "inbox" } },
    ],
  },
  {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: "call-1",
        toolName: "listMail",
        output: { type: "json", value: { count: 3 } },
      },
    ],
  },
  { role: "assistant", content: [{ type: "text", text: "Three mails found." }] },
];

describe("buildCompactionTranscript", () => {
  it("labels roles, keeps tool traffic, and drops reasoning", () => {
    const transcript = buildCompactionTranscript({ messages, budgetChars: 100_000 });

    expect(transcript).toContain("### user\nSort my inbox");
    expect(transcript).toContain("[tool call listMail]");
    expect(transcript).toContain("[tool result listMail]");
    expect(transcript).not.toContain("thinking hard");
  });

  it("keeps the head and the newest tail with an omission marker when over budget", () => {
    const long = (text: string): ModelMessage => ({ role: "user", content: text.repeat(200) });
    const overBudget = [
      { role: "user", content: "the original request" } satisfies ModelMessage,
      long("aged "),
      long("stale "),
      { role: "assistant", content: [{ type: "text", text: "the newest answer" }] } as ModelMessage,
    ];

    const transcript = buildCompactionTranscript({ messages: overBudget, budgetChars: 800 });

    expect(transcript).toContain("the original request");
    expect(transcript).toContain("the newest answer");
    expect(transcript).toContain("earlier messages omitted");
    expect(transcript).not.toContain("aged aged");
  });
});
