import type { MultiChoiceOutput } from "@reintersect/effect/schema";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { CONTINUE_PROMPT, harnessTurnLead } from "./harnessTurnInput";

const OUTPUT: typeof MultiChoiceOutput.Type = {
  answers: [
    { question: "Which environment should I target?", selected: "reply", reply: "Staging" },
    { question: "Anything else?", selected: "skipped" },
  ],
};

const asked: AgentUIMessage = {
  id: "reply-1",
  role: "assistant",
  parts: [
    {
      type: "tool-multiChoice",
      toolCallId: "toolu_q",
      state: "output-available",
      input: {
        questions: [
          {
            title: "Which environment should I target?",
            replies: [
              { reply: "Staging", replySubtitle: "" },
              { reply: "Production", replySubtitle: "" },
            ],
          },
          {
            title: "Anything else?",
            replies: [
              { reply: "No", replySubtitle: "" },
              { reply: "Yes", replySubtitle: "" },
            ],
          },
        ],
      },
      output: OUTPUT,
    },
  ],
};

const RENDERED = [
  "The member answered some of the questions you asked.",
  '1. "Which environment should I target?" They chose "Staging".',
  '2. "Anything else?" They skipped this question.',
].join("\n");

describe("harnessTurnLead", () => {
  it("renders the member's answer to the question the agent asked", () => {
    expect(
      harnessTurnLead({
        clientToolResult: {
          messageId: "reply-1",
          toolCallId: "toolu_q",
          toolName: "multiChoice",
          output: OUTPUT,
        },
        uiMessages: [asked],
        continuing: false,
      }),
    ).toStrictEqual({ prefix: RENDERED, fallback: undefined });
  });

  it("uses the titles the answer echoes when the question is no longer in the history", () => {
    expect(
      harnessTurnLead({
        clientToolResult: {
          messageId: "reply-1",
          toolCallId: "toolu_q",
          toolName: "multiChoice",
          output: OUTPUT,
        },
        uiMessages: [],
        continuing: false,
      }).prefix,
    ).toBe(RENDERED);
  });

  it("renders any other client tool result as a short generic prefix", () => {
    expect(
      harnessTurnLead({
        clientToolResult: {
          messageId: "reply-1",
          toolCallId: "toolu_c",
          toolName: "createConnection",
          output: { toolkitSlug: "linear", outcome: "connected" },
        },
        uiMessages: [],
        continuing: false,
      }).prefix,
    ).toBe(
      'The member answered your createConnection request: {"toolkitSlug":"linear","outcome":"connected"}',
    );
  });

  it("offers the continue prompt only to a turn that continues", () => {
    expect(harnessTurnLead({ uiMessages: [], continuing: true })).toStrictEqual({
      prefix: undefined,
      fallback: CONTINUE_PROMPT,
    });
    expect(harnessTurnLead({ uiMessages: [], continuing: false })).toStrictEqual({
      prefix: undefined,
      fallback: undefined,
    });
  });
});
