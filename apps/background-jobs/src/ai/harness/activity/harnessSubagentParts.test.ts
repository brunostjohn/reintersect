import type { HarnessSubagentTranscript } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { loadRawValues } from "./activityTestFixtures";
import { emptySubagentTranscript, transcribeSubagentMessage } from "./harnessSubagentParts";
import { SubagentMessageEvent } from "./harnessTaskEvents";

const PARENT = "toolu_parent";

const message = (fields: Record<string, unknown>) =>
  Schema.decodeUnknownSync(SubagentMessageEvent)({ parent_tool_use_id: PARENT, ...fields });

const assistant = (id: string, content: unknown) =>
  message({ type: "assistant", message: { id, content } });

const user = (content: unknown, toolUseResult?: unknown) =>
  message({
    type: "user",
    message: { role: "user", content },
    ...(toolUseResult === undefined ? {} : { tool_use_result: toolUseResult }),
  });

const transcribe = (...messages: ReadonlyArray<SubagentMessageEvent>) =>
  Array.reduce(messages, emptySubagentTranscript(), transcribeSubagentMessage);

const toolResult = (toolUseId: string, content: unknown, isError = false) => ({
  type: "tool_result",
  tool_use_id: toolUseId,
  content,
  is_error: isError,
});

describe("transcribeSubagentMessage", () => {
  it.effect("turns the captured subagent transcript into UI parts", () =>
    Effect.gen(function* () {
      const rawValues = yield* loadRawValues("claudeActivity");
      const messages = Array.filterMap(rawValues, (rawValue) =>
        Schema.decodeUnknownOption(SubagentMessageEvent)(rawValue),
      );

      const transcript = transcribe(...messages);

      expect(transcript.pending).toStrictEqual([
        { type: "step-start" },
        {
          type: "tool-bash",
          toolCallId: "toolu_01GejpuokBZBYp2DZkQXA7gQ",
          input: {
            command:
              'ls -A /reintersect/sandbox; echo "count: $(ls -A /reintersect/sandbox | wc -l)"',
          },
          providerExecuted: true,
          state: "output-available",
          output: {
            exitCode: 0,
            stdout: ".reintersect\n.reintersect-attachments\nrepositories\ncount: 3",
          },
        },
        { type: "step-start" },
        {
          type: "text",
          text: expect.stringContaining("contains 3 entries"),
          state: "done",
        },
      ]);
      expect(HashMap.size(transcript.calls)).toBe(0);
      expect(transcript.lastMessageId).toStrictEqual(Option.some("msg_011CfZy8L3SZRzzd95C9rrUb"));
    }),
  );

  it("keeps one part per tool call in the pending batch, the latest winning", () => {
    const transcript = transcribe(
      assistant("msg_1", [
        { type: "tool_use", id: "call_1", name: "Read", input: { file_path: "a" } },
      ]),
    );
    const settled = transcribeSubagentMessage(
      { ...transcript, pending: [] },
      user([toolResult("call_1", "alpha")]),
    );

    expect(transcript.pending).toStrictEqual([
      { type: "step-start" },
      {
        type: "tool-read",
        toolCallId: "call_1",
        input: { file_path: "a" },
        providerExecuted: true,
        state: "input-available",
      },
    ]);
    expect(settled.pending).toStrictEqual([
      {
        type: "tool-read",
        toolCallId: "call_1",
        input: { file_path: "a" },
        providerExecuted: true,
        state: "output-available",
        output: "alpha",
      },
    ]);
  });

  it("opens one step per model response and keeps reasoning", () => {
    const transcript = transcribe(
      assistant("msg_1", [{ type: "thinking", thinking: "Plan the listing." }]),
      assistant("msg_1", [{ type: "text", text: "Listing now." }]),
      assistant("msg_2", "Done."),
    );

    expect(transcript.pending).toStrictEqual([
      { type: "step-start" },
      { type: "reasoning", text: "Plan the listing.", state: "done" },
      { type: "text", text: "Listing now.", state: "done" },
      { type: "step-start" },
      { type: "text", text: "Done.", state: "done" },
    ]);
  });

  it("names host tools, external MCP tools and failed results like the main transcript", () => {
    const transcript = transcribe(
      assistant("msg_1", [
        {
          type: "tool_use",
          id: "host",
          name: "mcp__harness-tools__searchWorkspace",
          input: { q: "x" },
        },
        { type: "tool_use", id: "mcp", name: "mcp__linear__list_issues", input: {} },
        { type: "tool_use", id: "bash", name: "Bash", input: { command: "false" } },
      ]),
      user([toolResult("host", [{ type: "text", text: "found" }])]),
      user([toolResult("mcp", '{"issues":[]}')]),
      user([toolResult("bash", "boom", true)]),
    );
    const settled = transcript.pending.filter((part) => "toolCallId" in part);

    expect(settled).toStrictEqual([
      {
        type: "tool-searchWorkspace",
        toolCallId: "host",
        input: { q: "x" },
        providerExecuted: false,
        state: "output-available",
        output: "found",
      },
      {
        type: "dynamic-tool",
        toolName: "mcp__linear__list_issues",
        toolCallId: "mcp",
        input: {},
        providerExecuted: true,
        state: "output-available",
        output: { issues: [] },
      },
      {
        type: "tool-bash",
        toolCallId: "bash",
        input: { command: "false" },
        providerExecuted: true,
        state: "output-error",
        errorText: '{"exitCode":1,"stdout":"boom"}',
      },
    ]);
  });

  it("prefers the structured tool result when the message carries exactly one", () => {
    const transcript = transcribe(
      assistant("msg_1", [
        { type: "tool_use", id: "bash", name: "Bash", input: { command: "ls" } },
      ]),
      user([toolResult("bash", "a\nb")], { stdout: "a\nb", stderr: "", interrupted: false }),
    );

    expect(transcript.pending.at(-1)).toMatchObject({
      state: "output-available",
      output: { stdout: "a\nb", stderr: "", interrupted: false },
    });
  });

  it("skips the brief, unknown blocks and results of calls it never saw", () => {
    const start: HarnessSubagentTranscript = emptySubagentTranscript();
    const transcript = transcribe(
      user([{ type: "text", text: "Count the files." }]),
      user([toolResult("unknown", "ignored")]),
      assistant("msg_1", [{ type: "redacted_thinking", data: "opaque" }, { type: "image" }]),
    );

    expect(transcript).toStrictEqual(start);
  });
});
