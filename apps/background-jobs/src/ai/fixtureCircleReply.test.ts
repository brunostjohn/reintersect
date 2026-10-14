import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { describe, expect, it } from "@effect/vitest";
import {
  CIRCLE_REPLY_FIXTURE_ENDING,
  CIRCLE_REPLY_FIXTURE_MODEL_ID,
  circleReplyDelayMs,
  circleReplyQuestion,
  circleReplyStep,
  circleReplyText,
} from "#ai/fixtureCircleReply";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { countSentences, LONG_REPLY_MIN_SENTENCES } from "#circleAgent/longReply";
import { proseViolations } from "#voice/check";

const agentMessage = (request: string) =>
  [
    "## Now",
    "It is Monday in Ada's time zone.",
    "## Conversation",
    "<conversation>\n### Ada at 2026-10-12T09:00:00.000Z\n<request>\nan older ask\n</request>\n</conversation>",
    `## Request from Ada\n\n<request>\n${request}\n</request>`,
  ].join("\n\n");

const QUESTION = '<Mention type="agent" id="agent_1" label="Reintersect" /> when is the launch?';

const offering =
  (...toolNames: ReadonlyArray<string>) =>
  (toolName: string) =>
    toolNames.includes(toolName);

const functionTool = (name: string) => ({
  type: "function" as const,
  name,
  inputSchema: { type: "object" as const, properties: {} },
});

const drain = async (stream: ReadableStream<LanguageModelV4StreamPart>) => {
  const parts: LanguageModelV4StreamPart[] = [];
  const reader = stream.getReader();

  while (true) {
    const { done, value } = await reader.read();

    if (done) return parts;

    parts.push(value);
  }
};

describe("the circle reply fixture", () => {
  it("quotes the first sentence of the last request with mentions as names", () => {
    expect(circleReplyQuestion(agentMessage(`${QUESTION} And who owns it?`))).toBe(
      "@Reintersect when is the launch?",
    );
    expect(circleReplyText(agentMessage(QUESTION))).toBe(
      `You asked \`@Reintersect when is the launch?\` ${CIRCLE_REPLY_FIXTURE_ENDING}`,
    );
  });

  it("writes a reply the prose check accepts and the long reply rule leaves alone", () => {
    const reply = circleReplyText(
      agentMessage("Is the plan robust — or not? It `might` slip. Tell me. Now!"),
    );

    expect(proseViolations(reply, { emojiCap: 0 })).toEqual([]);
    expect(countSentences(reply)).toBeLessThan(LONG_REPLY_MIN_SENTENCES);
  });

  it("reads once with the first read tool on offer, then replies", () => {
    const message = agentMessage(QUESTION);

    expect(
      circleReplyStep({ message, toolResults: 0, offers: offering("GetCircles", "Reply") }),
    ).toEqual({
      _tag: "ToolCall",
      toolCallId: "fixturecircleread",
      toolName: "GetCircles",
      input: "{}",
    });
    expect(
      circleReplyStep({
        message,
        toolResults: 0,
        offers: offering("ReadDirectMessages", "GetCircles", "Reply"),
      }),
    ).toMatchObject({ toolName: "ReadDirectMessages" });
    expect(
      circleReplyStep({ message, toolResults: 1, offers: offering("GetCircles", "Reply") }),
    ).toEqual({
      _tag: "ToolCall",
      toolCallId: "fixturecirclereply1",
      toolName: "Reply",
      input: JSON.stringify({ message: circleReplyText(message) }),
    });
  });

  it("replies at once when only outcome tools are active, and again after a bounced reply", () => {
    const message = agentMessage(QUESTION);

    expect(circleReplyStep({ message, toolResults: 0, offers: offering("Reply") })).toMatchObject({
      toolName: "Reply",
      toolCallId: "fixturecirclereply0",
    });
    expect(circleReplyStep({ message, toolResults: 2, offers: offering("Reply") })).toMatchObject({
      toolName: "Reply",
      toolCallId: "fixturecirclereply2",
    });
  });

  it("answers in plain text where no Reply tool exists", () => {
    const message = agentMessage(QUESTION);

    expect(circleReplyStep({ message, toolResults: 0, offers: offering() })).toEqual({
      _tag: "Text",
      text: circleReplyText(message),
    });
  });

  it("waits only when the request carries the slow marker", () => {
    expect(circleReplyDelayMs(agentMessage(QUESTION))).toBe(0);
    expect(circleReplyDelayMs(agentMessage(`${QUESTION} e2e-slow`))).toBe(1500);
    expect(circleReplyDelayMs(agentMessage(`${QUESTION} e2e-slow-300`))).toBe(300);
    expect(circleReplyDelayMs(agentMessage(`${QUESTION} e2e-slow-99999`))).toBe(10_000);
  });

  it("streams one tool call per step through the fixture adapter", async () => {
    const options = {
      prompt: [{ role: "user", content: [{ type: "text", text: agentMessage(QUESTION) }] }],
      tools: [functionTool("GetCircles"), functionTool("Reply")],
    } as LanguageModelV4CallOptions;
    const { stream } = await createFixtureAdapter()(CIRCLE_REPLY_FIXTURE_MODEL_ID).doStream(
      options,
    );
    const parts = await drain(stream);

    expect(parts.map(({ type }) => type)).toEqual(["stream-start", "tool-call", "finish"]);
    expect(parts[1]).toMatchObject({ toolName: "GetCircles", input: "{}" });
  });
});
