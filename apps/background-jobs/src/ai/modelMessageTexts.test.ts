import type { ModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { modelMessageTexts } from "./modelMessageTexts";

const toolResult = (output: unknown): ModelMessage =>
  ({
    role: "tool",
    content: [{ type: "tool-result", toolCallId: "call-1", toolName: "Search", output }],
  }) as ModelMessage;

describe("modelMessageTexts", () => {
  it("keeps user text in both the string and the part form", () => {
    expect(
      modelMessageTexts([
        { role: "user", content: "plain :shipitnow:" },
        { role: "user", content: [{ type: "text", text: "part :lgtm_team:" }] },
      ]),
    ).toEqual(["plain :shipitnow:", "part :lgtm_team:"]);
  });

  it("keeps assistant text and skips reasoning, tool calls and files", () => {
    expect(
      modelMessageTexts([
        {
          role: "assistant",
          content: [
            { type: "reasoning", text: "thinking :hidden_reasoning:" },
            { type: "text", text: "answer :shipitnow:" },
            {
              type: "tool-call",
              toolCallId: "call-1",
              toolName: "LookupEmoji",
              input: { name: ":hidden_input:" },
            },
            { type: "file", data: "aGVsbG8=", mediaType: "text/plain" },
          ],
        },
      ]),
    ).toEqual(["answer :shipitnow:"]);
  });

  it("skips system messages and user file parts", () => {
    expect(
      modelMessageTexts([
        { role: "system", content: "system :hidden_system:" },
        {
          role: "user",
          content: [
            { type: "image", image: "aGVsbG8=", mediaType: "image/png" },
            { type: "text", text: "look :shipitnow:" },
          ],
        },
      ]),
    ).toEqual(["look :shipitnow:"]);
  });

  it("keeps a text tool result as is", () => {
    expect(modelMessageTexts([toolResult({ type: "text", value: "found :shipitnow:" })])).toEqual([
      "found :shipitnow:",
    ]);
  });

  it("stringifies a json tool result", () => {
    expect(
      modelMessageTexts([toolResult({ type: "json", value: { reaction: ":shipitnow:" } })]),
    ).toEqual(['{"reaction":":shipitnow:"}']);
  });

  it("keeps the text of a content tool result and skips its files", () => {
    expect(
      modelMessageTexts([
        toolResult({
          type: "content",
          value: [
            { type: "text", text: "caption :shipitnow:" },
            {
              type: "file",
              data: { type: "data", data: "aGVsbG8=" },
              mediaType: "image/png",
            },
          ],
        }),
      ]),
    ).toEqual(["caption :shipitnow:"]);
  });

  it("skips a denied tool execution", () => {
    expect(
      modelMessageTexts([toolResult({ type: "execution-denied", reason: "no :hidden:" })]),
    ).toEqual([]);
  });
});
