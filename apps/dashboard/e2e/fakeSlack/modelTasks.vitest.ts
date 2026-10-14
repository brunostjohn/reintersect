import {
  AnswerableAnswerSchema,
  answerablePrompt,
  ConsolidateAnswerSchema,
  consolidatePrompt,
  LineAnswerSchema,
  ProposalAnswerSchema,
  ReopensAnswerSchema,
  reopensPrompt,
  SameTopicAnswerSchema,
  sameTopicPrompt,
  statusProposalPrompt,
  titlePrompt,
} from "@reintersect/background-jobs/modelContracts";
import { ChannelKindAnswersSchema, channelKindPrompt } from "@reintersect/chat-import/channelKind";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  answerFrom,
  askFake,
  chatMessage,
  conversationCard,
  minutesAfter,
  PEOPLE,
  refusalFrom,
} from "./modelTestKit";
import { FAKE_GROUPING_ESCALATION_MODEL } from "./openRouter";

const AT = minutesAfter(60);

const QUESTION = chatMessage({ id: "m-1", text: "when does the beta ship?" });

const CARD = conversationCard({ id: "post-1", title: "Beta launch" });

const OTHER_CARD = conversationCard({ id: "post-2", title: "Beta launch" });

const CHANNEL_KIND_PROMPT = channelKindPrompt({
  providerLabel: "Slack",
  questions: [
    {
      handle: "c1",
      name: "company-announcements",
      purpose: "Company news",
      memberCount: 40,
      nameHint: true,
      shape: null,
    },
    {
      handle: "c2",
      name: "design-crit",
      purpose: "Where design gets reviewed",
      memberCount: 9,
      nameHint: false,
      shape: null,
    },
    {
      handle: "c3",
      name: "release-notes",
      purpose: "",
      memberCount: null,
      nameHint: true,
      shape: null,
    },
  ],
});

const promptWith = (text: string) =>
  titlePrompt({
    card: CARD,
    messages: [chatMessage({ id: "m-1", text })],
    people: PEOPLE,
    at: AT,
  });

describe("the fake model's task recognition", () => {
  it("answers the proactive and periodic tasks with the quiet answer", () => {
    expect(
      answerFrom({
        model: "reintersect-e2e/reopens",
        prompt: reopensPrompt(
          {
            message: QUESTION,
            decisions: [
              {
                id: "decision-1",
                title: "Ship the beta",
                statement: "The beta ships on Friday",
                decidedAt: minutesAfter(-600),
              },
            ],
          },
          PEOPLE,
        ),
        schema: ReopensAnswerSchema,
      }),
    ).toEqual({ relation: "unrelated", decisionId: "decision-1", evidence: "" });
    expect(
      answerFrom({
        model: "reintersect-e2e/same_topic",
        prompt: sameTopicPrompt({ input: { a: CARD, b: OTHER_CARD }, people: PEOPLE, at: AT }),
        schema: SameTopicAnswerSchema,
      }),
    ).toEqual({ relation: "different", confidence: 0.95 });
    expect(
      answerFrom({
        model: "reintersect-e2e/answerable",
        prompt: answerablePrompt(
          {
            question: QUESTION,
            knowledge: [{ id: "memory-1", kind: "memory", text: "The beta ships on Friday" }],
          },
          PEOPLE,
        ),
        schema: AnswerableAnswerSchema,
      }),
    ).toEqual({ answerable: false, answer: "", citations: [] });
    expect(
      answerFrom({
        model: "reintersect-e2e/status_proposal",
        prompt: statusProposalPrompt({
          cards: [["C1", CARD]],
          people: PEOPLE,
          statusSet: DEFAULT_STATUS_SET,
          takenLabels: [],
          slots: 2,
          at: AT,
        }),
        schema: ProposalAnswerSchema,
      }),
    ).toEqual({ proposals: [] });
    expect(
      answerFrom({
        model: "reintersect-e2e/consolidate",
        prompt: consolidatePrompt({
          day: "2026-10-12",
          cards: [["C1", CARD]],
          messages: [["M1", QUESTION, "C1"]],
          people: PEOPLE,
          at: AT,
        }),
        schema: ConsolidateAnswerSchema,
      }),
    ).toEqual({ merges: [], splits: [], renames: [] });
  });

  it("tells an import which channels are announcements by their name", () => {
    expect(
      answerFrom({
        model: FAKE_GROUPING_ESCALATION_MODEL,
        prompt: CHANNEL_KIND_PROMPT,
        schema: ChannelKindAnswersSchema,
      }),
    ).toEqual({
      answers: [
        { handle: "c1", kind: "posts" },
        { handle: "c2", kind: "chat" },
        { handle: "c3", kind: "posts" },
      ],
    });
  });

  it("leaves an imported member unmatched", () => {
    expect(
      answerFrom({
        model: "openai/gpt-6-luna",
        prompt: "Which candidate is this member?",
        schema: Schema.Struct({
          personId: Schema.NullOr(Schema.String),
          confidence: Schema.Literal("high", "medium", "low"),
        }),
      }),
    ).toEqual({ personId: null, confidence: "low" });
  });

  it("refuses a request whose answer schema it does not know, and names it", () => {
    expect(
      refusalFrom({
        model: "openai/gpt-6-luna",
        prompt: "Summarise the thread.",
        schema: Schema.Struct({ summary: Schema.String }),
      }),
    ).toEqual({
      status: 400,
      message:
        "The e2e model has no answer for model openai/gpt-6-luna, schema name generateObject, schema keys [summary]",
    });
  });

  it("refuses a task that arrives on another task's route", () => {
    expect(
      refusalFrom({
        model: "reintersect-e2e/title",
        prompt: promptWith("hello"),
        schema: LineAnswerSchema,
      }),
    ).toEqual({
      status: 400,
      message: "The e2e model got the title route with the answer schema of the line task",
    });
  });

  it("delays an answer only when the prompt carries the slow marker", () => {
    const delayOf = (text: string) =>
      askFake({
        model: "reintersect-e2e/title",
        prompt: promptWith(text),
        schema: Schema.Struct({ title: Schema.String }),
      }).delayMs;

    expect(delayOf("when does the beta ship?")).toBe(0);
    expect(delayOf("when does the beta ship? e2e-slow")).toBe(1500);
    expect(delayOf("when does the beta ship? e2e-slow-250")).toBe(250);
  });
});
