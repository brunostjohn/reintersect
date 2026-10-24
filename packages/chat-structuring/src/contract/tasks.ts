import { Schema } from "effect";
import {
  LineInputSchema,
  LineOutputSchema,
  SettledInputSchema,
  SettledOutputSchema,
  StatusInputSchema,
  StatusOutputSchema,
  TitleInputSchema,
  TitleOutputSchema,
} from "./cardTasks.ts";
import {
  ConsolidateInputSchema,
  ConsolidateOutputSchema,
  StatusProposalInputSchema,
  StatusProposalOutputSchema,
} from "./circleTasks.ts";
import {
  ActInputSchema,
  ActOutputSchema,
  AssignInputSchema,
  AssignOutputSchema,
  LinkInputSchema,
  LinkOutputSchema,
} from "./placementTasks.ts";
import {
  AnswerableInputSchema,
  AnswerableOutputSchema,
  ReopensInputSchema,
  ReopensOutputSchema,
  SameTopicInputSchema,
  SameTopicOutputSchema,
} from "./proactiveTasks.ts";
import { PromiseCheckInputSchema, PromiseCheckOutputSchema } from "./promiseCheckTasks.ts";
import { PromiseInputSchema, PromiseOutputSchema } from "./promiseTasks.ts";

export const STRUCTURING_CONTRACT_VERSION = "2026-10-23.2";

export const StructuringTaskSchema = Schema.Literal(
  "act",
  "link",
  "assign",
  "title",
  "line",
  "status",
  "settled",
  "status_proposal",
  "reopens",
  "same_topic",
  "answerable",
  "consolidate",
  "promise",
  "promise_check",
);

export const STRUCTURING_TASK_SCHEMAS = {
  act: { input: ActInputSchema, output: ActOutputSchema },
  link: { input: LinkInputSchema, output: LinkOutputSchema },
  assign: { input: AssignInputSchema, output: AssignOutputSchema },
  title: { input: TitleInputSchema, output: TitleOutputSchema },
  line: { input: LineInputSchema, output: LineOutputSchema },
  status: { input: StatusInputSchema, output: StatusOutputSchema },
  settled: { input: SettledInputSchema, output: SettledOutputSchema },
  status_proposal: { input: StatusProposalInputSchema, output: StatusProposalOutputSchema },
  reopens: { input: ReopensInputSchema, output: ReopensOutputSchema },
  same_topic: { input: SameTopicInputSchema, output: SameTopicOutputSchema },
  answerable: { input: AnswerableInputSchema, output: AnswerableOutputSchema },
  consolidate: { input: ConsolidateInputSchema, output: ConsolidateOutputSchema },
  promise: { input: PromiseInputSchema, output: PromiseOutputSchema },
  promise_check: { input: PromiseCheckInputSchema, output: PromiseCheckOutputSchema },
} as const satisfies Record<
  StructuringTask,
  { input: Schema.Schema.Any; output: Schema.Schema.Any }
>;

export type StructuringTask = typeof StructuringTaskSchema.Type;
