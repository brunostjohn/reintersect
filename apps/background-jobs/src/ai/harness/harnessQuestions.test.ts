import type { HarnessQuestionsInput, MultiChoiceInput } from "./harnessQuestions";
import { describe, expect, it } from "@effect/vitest";
import { agentClientToolCancellations } from "@reintersect/effect/schema";
import {
  fitsQuestionCard,
  harnessQuestionsText,
  harnessQuestionsToMultiChoice,
  renderQuestionAnswerPrompt,
} from "./harnessQuestions";

const capturedQuestion: HarnessQuestionsInput = {
  allowPartialAnswers: true,
  questions: [
    {
      id: "question-1",
      question: "Which greeting file should I create?",
      header: "Greeting",
      options: [
        { id: "option-1", label: "hello.txt", description: 'Create hello.txt containing "hello"' },
        { id: "option-2", label: "hi.txt", description: 'Create hi.txt containing "hi"' },
        { id: "option-3", label: "hey.txt", description: 'Create hey.txt containing "hey"' },
      ],
      allowMultiple: false,
      allowFreeForm: true,
    },
  ],
};

const { questions } = {
  questions: [
    {
      title: "Which checks should run?",
      multiSelect: true,
      replies: [
        { reply: "Lint", replySubtitle: "" },
        { reply: "Types", replySubtitle: "" },
        { reply: "Tests", replySubtitle: "" },
      ],
    },
    {
      title: "Which branch?",
      replies: [
        { reply: "main", replySubtitle: "" },
        { reply: "dev", replySubtitle: "" },
      ],
    },
  ],
} satisfies MultiChoiceInput;

describe("harnessQuestionsToMultiChoice", () => {
  it("presents the captured Claude Code question as our question card input", () => {
    expect(harnessQuestionsToMultiChoice(capturedQuestion)).toStrictEqual({
      questions: [
        {
          title: "Which greeting file should I create?",
          subtitle: "Greeting",
          replies: [
            { reply: "hello.txt", replySubtitle: 'Create hello.txt containing "hello"' },
            { reply: "hi.txt", replySubtitle: 'Create hi.txt containing "hi"' },
            { reply: "hey.txt", replySubtitle: 'Create hey.txt containing "hey"' },
          ],
        },
      ],
    });
  });

  it("marks multi-select questions and fills in what the harness leaves out", () => {
    const presented = harnessQuestionsToMultiChoice({
      allowPartialAnswers: true,
      questions: [
        {
          id: "question-1",
          question: "Which checks should run?",
          options: [
            { id: "option-1", label: "Lint" },
            { id: "option-2", label: "Types", preview: "pnpm typecheck" },
          ],
          allowMultiple: true,
        },
        { id: "question-2", question: "Anything else?" },
      ],
    });

    expect(presented).toStrictEqual({
      questions: [
        {
          title: "Which checks should run?",
          multiSelect: true,
          replies: [
            { reply: "Lint", replySubtitle: "" },
            { reply: "Types", replySubtitle: "" },
          ],
        },
        { title: "Anything else?", replies: [] },
      ],
    });
  });
});

describe("fitsQuestionCard", () => {
  const [question] = capturedQuestion.questions;

  it("takes one to four questions that each offer at least two replies", () => {
    expect(fitsQuestionCard(capturedQuestion)).toBe(true);
    expect(fitsQuestionCard({ ...capturedQuestion, questions: Array(4).fill(question) })).toBe(
      true,
    );
  });

  it("refuses free-form questions, single options, no questions and more than four", () => {
    const freeForm = { ...question, options: undefined };
    const single = { ...question, options: question.options?.slice(0, 1) };

    expect(fitsQuestionCard({ ...capturedQuestion, questions: [freeForm] })).toBe(false);
    expect(fitsQuestionCard({ ...capturedQuestion, questions: [question, single] })).toBe(false);
    expect(fitsQuestionCard({ ...capturedQuestion, questions: [] })).toBe(false);
    expect(fitsQuestionCard({ ...capturedQuestion, questions: Array(5).fill(question) })).toBe(
      false,
    );
  });
});

describe("harnessQuestionsText", () => {
  it("lists each question with its options as plain text", () => {
    expect(
      harnessQuestionsText({
        allowPartialAnswers: true,
        questions: [
          {
            id: "question-1",
            question: "Which greeting file should I create?",
            options: [{ id: "option-1", label: "hello.txt", description: "Say hello" }],
          },
          { id: "question-2", question: "Anything else?" },
        ],
      }),
    ).toBe("Which greeting file should I create?\n- hello.txt: Say hello\n\nAnything else?");
  });
});

describe("renderQuestionAnswerPrompt", () => {
  it("renders a single chosen reply for the captured question", () => {
    const { questions: greeting } = harnessQuestionsToMultiChoice(capturedQuestion);

    expect(
      renderQuestionAnswerPrompt({
        questions: greeting,
        output: {
          answers: [
            {
              question: "Which greeting file should I create?",
              selected: "reply",
              reply: "hi.txt",
            },
          ],
        },
      }),
    ).toBe(
      [
        "The member answered the questions you asked.",
        '1. "Which greeting file should I create?" They chose "hi.txt".',
      ].join("\n"),
    );
  });

  it("renders several chosen replies and a typed answer in question order", () => {
    expect(
      renderQuestionAnswerPrompt({
        questions,
        output: {
          answers: [
            {
              question: "Which checks should run?",
              selected: "replies",
              replies: ["Lint", "Tests"],
            },
            { question: "Which branch?", selected: "userTyped", answer: "a release branch" },
          ],
        },
      }),
    ).toBe(
      [
        "The member answered the questions you asked.",
        '1. "Which checks should run?" They chose "Lint", "Tests".',
        '2. "Which branch?" They answered in their own words: "a release branch".',
      ].join("\n"),
    );
  });

  it("says which questions were skipped when only some were answered", () => {
    expect(
      renderQuestionAnswerPrompt({
        questions,
        output: {
          answers: [
            { question: "Which checks should run?", selected: "skipped" },
            { question: "Which branch?", selected: "reply", reply: "dev" },
          ],
        },
      }),
    ).toBe(
      [
        "The member answered some of the questions you asked.",
        '1. "Which checks should run?" They skipped this question.',
        '2. "Which branch?" They chose "dev".',
      ].join("\n"),
    );
  });

  it("keeps a typed answer on its own line", () => {
    const prompt = renderQuestionAnswerPrompt({
      questions,
      output: {
        answers: [
          { question: "Which checks should run?", selected: "userTyped", answer: "all\nof them" },
        ],
      },
    });

    expect(prompt.split("\n")).toStrictEqual([
      "The member answered some of the questions you asked.",
      '1. "Which checks should run?" They answered in their own words: "all\\nof them".',
      '2. "Which branch?" They skipped this question.',
    ]);
  });

  it("tells the agent the member declined when every question was skipped", () => {
    const declined =
      "The member declined to answer the questions you asked. Continue with your best judgement, or ask differently.";

    expect(
      renderQuestionAnswerPrompt({
        questions,
        output: agentClientToolCancellations.multiChoice({ questions }),
      }),
    ).toBe(declined);
    expect(renderQuestionAnswerPrompt({ questions, output: { answers: [] } })).toBe(declined);
  });
});
