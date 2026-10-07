import { describe, expect, it } from "@effect/vitest";
import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
import { redactTranscriptParts } from "./harnessRedaction";

const SECRET = "sk-secret-value";

const TOKEN = "ghp_abcdefghijklmnop";

describe("redactTranscriptParts", () => {
  it("scrubs printed tokens from a command the way the main stream does", () => {
    expect(
      redactTranscriptParts(
        [
          {
            type: "tool-bash",
            toolCallId: "call-1",
            state: "output-available",
            input: { command: `echo ${SECRET}` },
            output: { exitCode: 0, output: `token ${TOKEN}` },
          },
          {
            type: "dynamic-tool",
            toolName: "exec_command",
            toolCallId: "call-2",
            state: "output-error",
            input: { cmd: "gh auth status" },
            errorText: `Bearer ${TOKEN} was refused`,
          },
        ],
        [SECRET],
      ),
    ).toStrictEqual([
      {
        type: "tool-bash",
        toolCallId: "call-1",
        state: "output-available",
        input: { command: "echo [Redacted]" },
        output: { exitCode: 0, output: "token [Redacted]" },
      },
      {
        type: "dynamic-tool",
        toolName: "exec_command",
        toolCallId: "call-2",
        state: "output-error",
        input: { cmd: "gh auth status" },
        errorText: "Bearer [Redacted] was refused",
      },
    ]);
  });

  it("scrubs known secrets from every other part", () => {
    expect(
      redactTranscriptParts(
        [
          mainAgentMessagePart(`Use ${SECRET} for the tests.`),
          { type: "reasoning", text: `Trying ${SECRET}.`, state: "done" },
          {
            type: "tool-read",
            toolCallId: "call-3",
            state: "output-available",
            input: { path: ".env" },
            output: `KEY=${SECRET}`,
          },
        ],
        [SECRET],
      ),
    ).toStrictEqual([
      mainAgentMessagePart("Use [Redacted] for the tests."),
      { type: "reasoning", text: "Trying [Redacted].", state: "done" },
      {
        type: "tool-read",
        toolCallId: "call-3",
        state: "output-available",
        input: { path: ".env" },
        output: "KEY=[Redacted]",
      },
    ]);
  });

  it("scrubs a secret from the whole streamed text, not delta by delta", () => {
    expect(
      redactTranscriptParts(
        [{ type: "text", text: "The key is sk-secret-value, keep it.", state: "streaming" }],
        [SECRET],
      ),
    ).toStrictEqual([
      { type: "text", text: "The key is [Redacted], keep it.", state: "streaming" },
    ]);
  });

  it("holds back the start of a secret until the rest of it streams in", () => {
    expect(
      redactTranscriptParts(
        [
          { type: "text", text: "The key is sk-sec", state: "streaming" },
          { type: "reasoning", text: "Reading sk-secret-va", state: "streaming" },
          { type: "text", text: "Ends with sk-sec", state: "done" },
        ],
        [SECRET],
      ),
    ).toStrictEqual([
      { type: "text", text: "The key is ", state: "streaming" },
      { type: "reasoning", text: "Reading ", state: "streaming" },
      { type: "text", text: "Ends with sk-sec", state: "done" },
    ]);
  });
});
