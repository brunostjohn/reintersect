import type { ModelMessage, ToolResultPart } from "ai";
import { describe, expect, it } from "vitest";
import { prepareCompactionHistory } from "./history";

const TOOL_PART_CHAR_LIMIT = 16_000;

const conversation: ModelMessage[] = [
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

const textOf = (message: ModelMessage | undefined) => {
  if (message === undefined) return "";
  if (typeof message.content === "string") return message.content;

  const parts = message.content as readonly { readonly type: string; readonly text?: string }[];

  return parts.map((part) => part.text ?? `[${part.type}]`).join("\n");
};

const resultMessage = (output: ToolResultPart["output"]): ModelMessage => ({
  role: "tool",
  content: [{ type: "tool-result", toolCallId: "call-1", toolName: "readFile", output }],
});

const longMessage = (word: string): ModelMessage => ({
  role: "user",
  content: word.repeat(240),
});

describe("prepareCompactionHistory", () => {
  it("keeps text, textualises tool traffic, and drops reasoning", () => {
    const prepared = prepareCompactionHistory({ messages: conversation });

    expect(prepared.map(({ role }) => role)).toStrictEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
    expect(textOf(prepared[1])).not.toContain("thinking hard");
    expect(textOf(prepared[1])).toContain("On it.");
    expect(textOf(prepared[1])).toContain(
      '<tool_call name="listMail" id="call-1">\n{"folder":"inbox"}\n</tool_call>',
    );
    expect(textOf(prepared[2])).toContain(
      '<tool_result name="listMail" id="call-1">\n{"count":3}\n</tool_result>',
    );
  });

  it("keeps image and file parts on user messages and drops blank text parts", () => {
    const prepared = prepareCompactionHistory({
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "   " },
            { type: "image", image: "aGk=", mediaType: "image/png" },
            { type: "file", data: "aGk=", mediaType: "application/pdf", filename: "spec.pdf" },
          ],
        },
      ],
    });

    expect(prepared[0]?.content).toStrictEqual([
      { type: "image", image: "aGk=", mediaType: "image/png" },
      { type: "file", data: "aGk=", mediaType: "application/pdf", filename: "spec.pdf" },
    ]);
  });

  it("drops messages whose content becomes empty", () => {
    const prepared = prepareCompactionHistory({
      messages: [
        { role: "user", content: "" },
        { role: "assistant", content: [{ type: "reasoning", text: "just thinking" }] },
        {
          role: "tool",
          content: [{ type: "tool-approval-response", approvalId: "approval-1", approved: true }],
        },
        { role: "user", content: "Keep me" },
      ],
    });

    expect(prepared).toHaveLength(1);
    expect(textOf(prepared[0])).toBe("Keep me");
  });

  it("renders every tool result output shape", () => {
    const prepared = prepareCompactionHistory({
      messages: [
        resultMessage({ type: "text", value: "plain text" }),
        resultMessage({ type: "error-text", value: "it exploded" }),
        resultMessage({ type: "error-json", value: { code: 500 } }),
        resultMessage({
          type: "content",
          value: [
            { type: "text", text: "row one" },
            { type: "file", data: { type: "text", text: "hi" }, mediaType: "image/png" },
            { type: "file", data: { type: "text", text: "hi" }, mediaType: "application/pdf" },
          ],
        }),
      ],
    });

    expect(textOf(prepared[0])).toContain("plain text");
    expect(textOf(prepared[1])).toContain("it exploded");
    expect(textOf(prepared[2])).toContain('{"code":500}');
    expect(textOf(prepared[3])).toContain("row one\n[image image/png]\n[file application/pdf]");
  });

  it("clips an oversized tool result and marks it truncated", () => {
    const huge = "x".repeat(TOOL_PART_CHAR_LIMIT + 500);

    const text = textOf(
      prepareCompactionHistory({
        messages: [resultMessage({ type: "text", value: huge })],
      })[0],
    );

    expect(text.endsWith("[truncated]\n</tool_result>")).toBe(true);
    expect(text.length).toBeLessThan(huge.length);
  });

  it("drops the oldest messages that do not fit and says how many went", () => {
    const prepared = prepareCompactionHistory({
      messages: [longMessage("aged "), longMessage("stale "), longMessage("fresh ")],
      contextWindow: 5000,
    });

    expect(prepared).toHaveLength(2);
    expect(textOf(prepared[0])).toBe(
      "[The first 2 messages of the conversation were omitted from this compaction input because they did not fit.]",
    );
    expect(textOf(prepared[1])).toContain("fresh");
  });

  it("keeps the newest message even when nothing fits", () => {
    const prepared = prepareCompactionHistory({
      messages: [longMessage("aged "), longMessage("fresh ")],
      contextWindow: 1000,
    });

    expect(prepared).toHaveLength(2);
    expect(textOf(prepared[1])).toContain("fresh");
  });

  it("does not fit anything without a context window", () => {
    const messages = [longMessage("aged "), longMessage("stale "), longMessage("fresh ")];

    expect(prepareCompactionHistory({ messages })).toHaveLength(3);
    expect(prepareCompactionHistory({ messages, contextWindow: 200_000 })).toHaveLength(3);
  });
});
