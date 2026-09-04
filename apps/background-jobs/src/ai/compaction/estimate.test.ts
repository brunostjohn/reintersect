import type { ModelMessage } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "vitest";
import {
  CHARS_PER_TOKEN,
  estimateContextTokens,
  estimateSerializedTokens,
  NATIVE_FILE_PART_TOKENS,
  NATIVE_IMAGE_PART_TOKENS,
} from "./estimate";

const CONTEXT_WINDOW = 200_000;
const COMPACTION_THRESHOLD = 0.8;

const userMessage = (text: string): ModelMessage => ({ role: "user", content: text });

const screenshotBytes = (bytes: number) => new Uint8Array(bytes).fill(137);

const userMessageWithImage = (text: string, bytes: number): ModelMessage => ({
  role: "user",
  content: [
    { type: "text", text },
    { type: "image", image: screenshotBytes(bytes), mediaType: "image/png" },
  ],
});

const userMessageWithFile = (text: string, bytes: number): ModelMessage => ({
  role: "user",
  content: [
    { type: "text", text },
    {
      type: "file",
      data: screenshotBytes(bytes),
      mediaType: "application/pdf",
      filename: "brief.pdf",
    },
  ],
});

const toolMessageWithFile = (bytes: number): ModelMessage => ({
  role: "tool",
  content: [
    {
      type: "tool-result",
      toolCallId: "call-1",
      toolName: "ReadFile",
      output: {
        type: "content",
        value: [
          { type: "text", text: "{}" },
          {
            type: "file",
            mediaType: "image/png",
            data: { type: "data", data: screenshotBytes(bytes) },
          },
        ],
      },
    },
  ],
});

const assistantWithUsage = (inputTokens: number, outputTokens: number) =>
  ({
    id: "assistant-1",
    role: "assistant",
    parts: [],
    metadata: { usage: { inputTokens, outputTokens } },
  }) as unknown as AgentUIMessage;

describe("estimateSerializedTokens", () => {
  it("scales with the serialized size of the messages", () => {
    const messages = [userMessage("a".repeat(400))];

    expect(estimateSerializedTokens(messages)).toBe(
      Math.ceil(JSON.stringify(messages).length / CHARS_PER_TOKEN),
    );
  });

  it("keeps a screenshot far below the compaction threshold", () => {
    const tokens = estimateSerializedTokens([
      userMessage("Earlier turn"),
      userMessageWithImage("What does this show?", 100 * 1024),
    ]);

    expect(tokens).toBeLessThan(CONTEXT_WINDOW * COMPACTION_THRESHOLD);
    expect(tokens).toBeGreaterThan(NATIVE_IMAGE_PART_TOKENS);
  });

  it("counts a native file part as a fixed budget instead of its bytes", () => {
    const small = estimateSerializedTokens([userMessageWithFile("Read it", 1024)]);
    const large = estimateSerializedTokens([userMessageWithFile("Read it", 4 * 1024 * 1024)]);

    expect(small).toBe(large);
    expect(large).toBeGreaterThan(NATIVE_FILE_PART_TOKENS);
    expect(large).toBeLessThan(CONTEXT_WINDOW * COMPACTION_THRESHOLD);
  });

  it("counts native bytes attached to a tool result once", () => {
    const tokens = estimateSerializedTokens([toolMessageWithFile(2 * 1024 * 1024)]);

    expect(tokens).toBeGreaterThan(NATIVE_IMAGE_PART_TOKENS);
    expect(tokens).toBeLessThan(NATIVE_IMAGE_PART_TOKENS + 100);
  });
});

describe("estimateContextTokens", () => {
  it("uses the last step's reported usage as a floor mid-run", () => {
    const tokens = estimateContextTokens({
      messages: [userMessage("hi")],
      uiMessages: [],
      lastStepUsage: {
        inputTokens: 120_000,
        outputTokens: 3000,
        totalTokens: 123_000,
      } as never,
    });

    expect(tokens).toBe(123_000);
  });

  it("counts new oversized search results even when previous step usage was small", () => {
    const messages: ModelMessage[] = [
      userMessage("Find AGENTS.md"),
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "search-1",
            toolName: "SearchFiles",
            output: { type: "text", value: "a".repeat(1_200_000) },
          },
        ],
      },
    ];
    const tokens = estimateContextTokens({
      messages,
      uiMessages: [],
      lastStepUsage: { inputTokens: 34_547, outputTokens: 218, totalTokens: 34_765 } as never,
    });

    expect(tokens).toBe(estimateSerializedTokens(messages));
    expect(tokens).toBeGreaterThan(272_000);
  });

  it("sums input and output when the step usage has no total", () => {
    const tokens = estimateContextTokens({
      messages: [userMessage("hi")],
      uiMessages: [],
      lastStepUsage: { inputTokens: 100, outputTokens: 20 } as never,
    });

    expect(tokens).toBe(120);
  });

  it("uses the last persisted assistant usage as a floor at step zero", () => {
    const tokens = estimateContextTokens({
      messages: [userMessage("hi")],
      uiMessages: [assistantWithUsage(90_000, 4000)],
    });

    expect(tokens).toBe(94_000);
  });

  it("falls back to the serialized estimate when it exceeds the persisted usage", () => {
    const messages = [userMessage("a".repeat(80_000))];

    const tokens = estimateContextTokens({
      messages,
      uiMessages: [assistantWithUsage(10, 5)],
    });

    expect(tokens).toBe(estimateSerializedTokens(messages));
  });
});
