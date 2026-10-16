import type { ScriptConnectionOutput } from "./scriptTypes";
import type { ToolPartState } from "./types";
import { toolInvocation } from "./toolInvocation";

const QUESTIONS = [
  {
    title: "Which inbox should I summarise?",
    subtitle: "You have two connected accounts and they have very different volumes.",
    replies: [
      {
        reply: "Work",
        replySubtitle: "The shared account the team reads every morning.",
        recommended: true,
      },
      { reply: "Personal", replySubtitle: "Your own mail, mostly newsletters." },
      { reply: "Both", replySubtitle: "One combined digest, roughly twice as long." },
    ],
  },
  {
    title: "How far back should I look?",
    replies: [
      { reply: "Since yesterday", replySubtitle: "About forty messages." },
      { reply: "The last week", replySubtitle: "Closer to three hundred." },
    ],
  },
  {
    title: "Where should the summary land?",
    subtitle: "I can post it for you or just show it here.",
    replies: [
      { reply: "Here only", replySubtitle: "Nothing leaves this conversation." },
      { reply: "Post to #design", replySubtitle: "Visible to everyone in the channel." },
    ],
  },
  {
    title: "Should I flag anything that needs a reply?",
    replies: [
      { reply: "Yes, list them separately", replySubtitle: "Adds a short action list." },
      { reply: "No", replySubtitle: "Just the summary." },
    ],
  },
] as const;

export type MultiChoiceAnswerKind = "reply" | "userTyped" | "skipped";

const answerFor = (questionIndex: number, kind: MultiChoiceAnswerKind) => {
  const question = QUESTIONS[questionIndex];

  if (kind === "skipped") return { question: question.title, selected: "skipped" as const };
  if (kind === "userTyped") {
    return {
      question: question.title,
      selected: "userTyped" as const,
      answer: "Neither — summarise the shared account but skip anything already archived.",
    };
  }

  return {
    question: question.title,
    selected: "reply" as const,
    reply: question.replies[0].reply,
  };
};

interface MultiChoicePartOptions {
  state: ToolPartState;
  questionCount: number;
  answers: MultiChoiceAnswerKind[];
  ordinal: number;
}

export const multiChoicePart = ({
  state,
  questionCount,
  answers,
  ordinal,
}: MultiChoicePartOptions) => ({
  type: "tool-multiChoice" as const,
  ...toolInvocation({
    state,
    toolCallId: `ltksmc${ordinal}`,
    input: { questions: QUESTIONS.slice(0, questionCount) },
    output: { answers: answers.map((kind, index) => answerFor(index, kind)) },
    errorText: "The prompt closed before an answer arrived.",
  }),
});

export type ConnectionOutcome = "connected" | "alreadyConnected" | "cancelled" | "failed";

const connectionOutput = (
  toolkitSlug: string,
  outcome: ConnectionOutcome,
): ScriptConnectionOutput =>
  outcome === "failed"
    ? { toolkitSlug, outcome, reason: "the provider returned invalid_scope during the callback" }
    : { toolkitSlug, outcome };

interface CreateConnectionPartOptions {
  state: ToolPartState;
  toolkitSlug: string;
  outcome: ConnectionOutcome;
  ordinal: number;
}

export const createConnectionPart = ({
  state,
  toolkitSlug,
  outcome,
  ordinal,
}: CreateConnectionPartOptions) => ({
  type: "tool-createConnection" as const,
  ...toolInvocation({
    state,
    toolCallId: `ltkscc${ordinal}`,
    input: {
      toolkitSlug,
      purpose: "read the issues assigned to you this sprint",
    },
    output: connectionOutput(toolkitSlug, outcome),
    errorText: "The connection request could not be delivered to the browser.",
  }),
});
