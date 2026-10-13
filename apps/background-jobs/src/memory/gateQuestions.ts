import type { MemoryExtractionSourceKind, MemoryModelInput } from "@reintersect/agent-memory";
import type { NoulQuestion } from "@reintersect/effect/services";
import { MemorySourceKindLiteral } from "@reintersect/agent-memory";
import { noul } from "@reintersect/effect/services";
import { Array, Config, Record, Schema } from "effect";

export const MEMORY_GATE_QUESTIONS_VERSION = "2026-10-12.1";

export const MEMORY_GATE_DEFAULT_MODEL = "jev-1.13.0";

const MEMORY_GATE_DEFAULT_THRESHOLDS: Record.ReadonlyRecord<MemoryExtractionSourceKind, number> = {
  agent_chat: 0.15,
  call_transcript: 0.1,
  circle_conversation: 0.15,
  coding_session: 0.15,
  connector: 0.1,
};

const EARLIER_MESSAGES_CONTEXT =
  "`source` says where the messages come from. `earlier_messages` came before `messages` and only explain who and what `messages` refer to; judge `messages` alone.";

const WORK_QUESTION = noul(
  {
    question:
      "Do `messages` state a work fact worth remembering after this exchange: a decision that was settled, a commitment a named person made, the current state of someone's work, who owns or does what, how the organisation, a product or a codebase works, or how a person wants work done?",
    context: EARLIER_MESSAGES_CONTEXT,
  },
  {
    true: "At least one message states something about the work, the team, the organisation, a product or a codebase that stays true after this exchange: a decision and what it rules out, a promise with what and when, a status or an arrangement, an owner, a term, where something lives, a convention, a gotcha, a figure someone quoted, or a standing preference for how work is done",
    false:
      "The messages only carry out the exchange in front of them: requests, questions, instructions for this one task, drafts, the agent's answers built from searches and tool output, summaries, greetings, thanks, acknowledgements and status chatter, with nothing a colleague needs to know later",
  },
);

const REPOSITORY_QUESTION = noul(
  {
    question:
      "Does this coding session reveal something about the repository in `repositories` that the next session must know before it starts work and cannot read in the repository itself?",
    context: `${EARLIER_MESSAGES_CONTEXT} A tool message is a command the agent ran with its output. Command output is evidence for a fact, never a fact by itself.`,
  },
  {
    true: "The session shows a command that builds, tests, lints, migrates or runs the code and which script wraps it, a failure together with the command or setting that fixed it, an environment requirement, where something lives or what a directory owns, a convention the code follows, a norm reviewers enforce, a flaky test and what to do about it, or a decision about the stack, the tooling or the layout with its reason",
    false:
      "The session only carried out a task: what the agent was asked, what it tried and ran and in what order, counts of tests or files, command output with no lesson in it, file contents, what it changed this time and what it reported back",
  },
);

const PERSON_QUESTION = noul(
  {
    question:
      "Does the person in `messages` give a standing instruction or preference about how they want work done, one that holds beyond the task in front of them?",
    context: EARLIER_MESSAGES_CONTEXT,
  },
  {
    true: "The person says how they always or never want something done, a tool or a flow they prefer, a habit they repeat across tasks, a correction meant to stick such as from now on or stop doing that, or the name they keep using for a thing",
    false:
      "Every instruction only shapes the task in front of the agent, or the person gives no instruction at all",
  },
);

const PERSONAL_QUESTION = noul(
  {
    question:
      "Does a person in `messages` share something about themselves, or about someone in their life, as a person rather than as a worker?",
    context: EARLIER_MESSAGES_CONTEXT,
  },
  {
    true: "A message mentions, even in passing beside a request, family or relationships, pets, where they live, health, food, hobbies, travel, music, books, games, sport, a milestone, how they feel about something, or what they did or plan to do outside work",
    false: "The messages carry no personal detail: only work, requests, greetings or thanks",
  },
);

const WORK_QUESTIONS: Record.ReadonlyRecord<string, NoulQuestion> = { work: WORK_QUESTION };

const CODING_SESSION_QUESTIONS: Record.ReadonlyRecord<string, NoulQuestion> = {
  repository: REPOSITORY_QUESTION,
  person: PERSON_QUESTION,
};

const sourceQuestions = (sourceKind: MemoryExtractionSourceKind) =>
  sourceKind === "coding_session" ? CODING_SESSION_QUESTIONS : WORK_QUESTIONS;

export const memoryGateQuestions = ({
  personalExtraction,
  sourceKind,
}: MemoryModelInput["mode"]) =>
  personalExtraction
    ? Record.set(sourceQuestions(sourceKind), "personal", PERSONAL_QUESTION)
    : sourceQuestions(sourceKind);

export const memoryGateThreshold = (sourceKind: MemoryExtractionSourceKind) =>
  MEMORY_GATE_DEFAULT_THRESHOLDS[sourceKind];

export interface MemoryGateExtractsOptions {
  readonly probability: number;
  readonly threshold: number;
}

export const memoryGateExtracts = ({ probability, threshold }: MemoryGateExtractsOptions) =>
  probability >= threshold;

const MemoryGateDisabledKindsSchema = Schema.compose(
  Schema.split(","),
  Schema.Array(Schema.compose(Schema.Trim, MemorySourceKindLiteral)),
);

export const memoryGateEnabled = Config.boolean("AI_MEMORY_GATE_ENABLED").pipe(
  Config.withDefault(false),
);

export const memoryGateTuning = Config.all({
  model: Config.string("AI_MEMORY_GATE_JEV_MODEL").pipe(
    Config.withDefault(MEMORY_GATE_DEFAULT_MODEL),
  ),
  threshold: Config.option(
    Config.number("AI_MEMORY_GATE_THRESHOLD").pipe(
      Config.validate({
        message: "AI_MEMORY_GATE_THRESHOLD must be between 0 and 1",
        validation: (threshold) => threshold >= 0 && threshold <= 1,
      }),
    ),
  ),
  disabledKinds: Schema.Config("AI_MEMORY_GATE_DISABLED_KINDS", MemoryGateDisabledKindsSchema).pipe(
    Config.withDefault(Array.empty<MemoryExtractionSourceKind>()),
  ),
});
