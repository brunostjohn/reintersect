import type { StopCondition, ToolSet } from "ai";
import type { SubmitStoryUpdate } from "#stories/write/contract";
import type { StoryEvidenceRegistry } from "#stories/write/loopTypes";
import type { StoryPassContext, StoryUpdateValidation } from "#stories/write/types";
import { Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { Array, Effect, identity, Option, Ref, Schema } from "effect";
import { NoChangeSchema, SubmitStoryUpdateSchema } from "#stories/write/contract";
import { STORY_WRITER_NO_CHANGE_TOOL, STORY_WRITER_SUBMIT_TOOL } from "#stories/write/instructions";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { finalizeVoice, validateUpdate } from "#stories/write/validate/index";

export const StoryWriterToolResult = Schema.Struct({
  accepted: Schema.Boolean,
  problems: Schema.Array(Schema.String),
  message: Schema.String,
});

type StoryWriterToolResult = typeof StoryWriterToolResult.Type;

export const SubmitStoryUpdateTool = Tool.make(STORY_WRITER_SUBMIT_TOOL, {
  description:
    "Submit this pass's update to the story: the ops in the order they apply and a one-line summary for the revision history. When it comes back with accepted false, fix every problem it lists and submit the whole update again.",
  parameters: SubmitStoryUpdateSchema.fields,
  success: StoryWriterToolResult,
});

export const NoChangeTool = Tool.make(STORY_WRITER_NO_CHANGE_TOOL, {
  description: "End this pass without changing the story, and say why nothing needs to change.",
  parameters: NoChangeSchema.fields,
  success: StoryWriterToolResult,
});

const StoryWriterTerminalToolkit = Toolkit.make(SubmitStoryUpdateTool, NoChangeTool);

export const STORY_WRITER_TERMINAL_TOOL_NAMES: ReadonlyArray<string> = [
  STORY_WRITER_SUBMIT_TOOL,
  STORY_WRITER_NO_CHANGE_TOOL,
];

const RECORDED_MESSAGE = "Recorded. This pass ends here, so call no more tools.";

const DROPPED_MESSAGE =
  "Recorded. The ops that still had problems were dropped, and this pass ends here, so call no more tools.";

const REPAIR_MESSAGE = `Nothing was applied yet. Fix every problem listed and call ${STORY_WRITER_SUBMIT_TOOL} again with the whole update. This is the one retry, and ops that are still wrong after it are dropped.`;

const ALREADY_ENDED: StoryWriterToolResult = {
  accepted: true,
  problems: [],
  message:
    "This pass already ended with an earlier call, so this call changed nothing. Call no more tools.",
};

interface TerminalState {
  readonly recorded: Option.Option<StoryWriterOutcome>;
  readonly pending: Option.Option<StoryWriterOutcome>;
  readonly repaired: boolean;
}

const INITIAL_STATE: TerminalState = {
  recorded: Option.none(),
  pending: Option.none(),
  repaired: false,
};

type TerminalDecision = (current: TerminalState) => readonly [StoryWriterToolResult, TerminalState];

const submittedOutcome = (update: SubmitStoryUpdate, checked: StoryUpdateValidation) => {
  const voiced = finalizeVoice({ ops: checked.ops, summary: update.summary });

  return StoryWriterOutcome.Submitted({
    ops: voiced.ops,
    drops: checked.drops,
    problems: checked.problems,
    summary: voiced.summary,
  });
};

const TerminalRecorded = Schema.Struct({ accepted: Schema.Literal(true) });

const isTerminalRecorded = Schema.is(TerminalRecorded);

export const terminalRecorded: StopCondition<ToolSet> = ({ steps }) =>
  Array.some(steps, ({ toolResults }) =>
    Array.some(
      toolResults,
      ({ toolName, output }) =>
        Array.contains(STORY_WRITER_TERMINAL_TOOL_NAMES, toolName) && isTerminalRecorded(output),
    ),
  );

export interface MakeTerminalToolsOptions {
  readonly ctx: StoryPassContext;
  readonly registry: StoryEvidenceRegistry;
}

export const makeStoryWriterTerminalTools = Effect.fn("stories.write.terminalTools")(function* ({
  ctx,
  registry,
}: MakeTerminalToolsOptions) {
  const runtime = yield* Effect.runtime<never>();

  const state = yield* Ref.make(INITIAL_STATE);

  const settle = (decide: TerminalDecision) =>
    Ref.modify(state, (current) =>
      Option.isSome(current.recorded) ? ([ALREADY_ENDED, current] as const) : decide(current),
    );

  const record =
    (outcome: StoryWriterOutcome, problems: ReadonlyArray<string>): TerminalDecision =>
    (current) => [
      {
        accepted: true,
        problems,
        message: Array.isNonEmptyReadonlyArray(problems) ? DROPPED_MESSAGE : RECORDED_MESSAGE,
      },
      { ...current, recorded: Option.some(outcome) },
    ];

  const submit = (update: SubmitStoryUpdate) =>
    Effect.gen(function* () {
      const evidence = yield* registry.evidence;

      const checked = validateUpdate({ ...ctx, evidence }, update);
      const problems = Array.map(checked.problems, ({ message }) => message);
      const outcome = submittedOutcome(update, checked);

      return yield* settle((current) =>
        Array.isNonEmptyReadonlyArray(problems) && !current.repaired
          ? [
              { accepted: false, problems, message: REPAIR_MESSAGE },
              { ...current, repaired: true, pending: Option.some(outcome) },
            ]
          : record(outcome, problems)(current),
      );
    });

  const tools: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: StoryWriterTerminalToolkit,
    runtime,
    transformToolEffect: identity,
  }).pipe(
    Effect.provide(
      StoryWriterTerminalToolkit.toLayer(
        Effect.succeed({
          SubmitStoryUpdate: submit,
          NoChange: ({ reason }) => settle(record(StoryWriterOutcome.NoChange({ reason }), [])),
        } satisfies Toolkit.HandlersFrom<(typeof StoryWriterTerminalToolkit)["tools"]>),
      ),
    ),
  );

  return {
    tools,
    outcome: Effect.map(Ref.get(state), ({ recorded, pending }) =>
      Option.orElse(recorded, () => pending),
    ),
    repaired: Effect.map(Ref.get(state), ({ repaired }) => repaired),
  };
});
