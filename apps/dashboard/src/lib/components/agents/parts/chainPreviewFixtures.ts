import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ChainPart, PartByType } from "./types";
import { projectItemPreview } from "@reintersect/database/agentTranscript";

type MultiChoiceToolPart = PartByType<"tool-multiChoice">;

export const previewOf = <Part extends ChainPart>(part: Part, partIndex = 0) =>
  projectItemPreview({
    partIndex,
    stepIndex: 0,
    segmentAnchor: 0,
    hidden: false,
    part: part as unknown as TranscriptPart,
  }) as unknown as Part;

const MULTI_CHOICE_QUESTIONS = [
  {
    title: "Which inbox should I triage first?",
    subtitle: "I can only work through one before the standup.",
    replies: [
      { reply: "Support", replySubtitle: "The shared customer inbox.", recommended: true },
      { reply: "Sales", replySubtitle: "Inbound leads from the website." },
    ],
  },
  {
    title: "How far back should I look?",
    replies: [
      { reply: "This week", replySubtitle: "Threads from the last seven days." },
      { reply: "This month", replySubtitle: "Threads from the last thirty days." },
    ],
  },
  {
    title: "Should I draft replies?",
    replies: [
      { reply: "Yes", replySubtitle: "Leave drafts for you to send." },
      { reply: "No", replySubtitle: "Only label and summarise." },
    ],
  },
];

const MULTI_CHOICE_ANSWERS = [
  { question: "Which inbox should I triage first?", selected: "reply", reply: "Support" },
  { question: "How far back should I look?", selected: "userTyped", answer: "Since Monday" },
  { question: "Should I draft replies?", selected: "skipped" },
];

type MultiChoiceFixtureState = "input-streaming" | "input-available" | "output-available";

export const multiChoiceFixture = (state: MultiChoiceFixtureState) =>
  ({
    type: "tool-multiChoice",
    toolCallId: "choice-1",
    state,
    ...(state !== "input-streaming" && { input: { questions: MULTI_CHOICE_QUESTIONS } }),
    ...(state === "output-available" && { output: { answers: MULTI_CHOICE_ANSWERS } }),
  }) as unknown as MultiChoiceToolPart;
