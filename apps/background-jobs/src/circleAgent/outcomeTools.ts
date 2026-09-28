import type { OutcomeToolsOptions } from "./toolkitTypes";
import { Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset, InvocationStatus } from "@reintersect/effect/ai";
import { Array, Data, Effect, identity, Option, Record, Ref, Schema } from "effect";

export type CircleAgentChoice = Data.TaggedEnum<{
  Reply: { readonly message: string };
  StartRun: { readonly acknowledgement: string; readonly brief: string };
  StartDecision: Record.ReadonlyRecord<never, never>;
  StayQuiet: Record.ReadonlyRecord<never, never>;
}>;

export const CircleAgentChoice = Data.taggedEnum<CircleAgentChoice>();

const RECORDED_MESSAGE = "Recorded. This turn ends here, so call no more tools.";

const ALREADY_ENDED_MESSAGE =
  "This turn already ended with an earlier outcome, so this call changed nothing. Call no more tools.";

const OutcomeRecorded = Schema.Struct({ recorded: Schema.Boolean, message: Schema.String });

const boundedText = (maxLength: number, description: string) =>
  Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(maxLength),
    Schema.annotations({ description, jsonSchema: {} }),
  );

const Reply = Tool.make("Reply", {
  description:
    "Post your answer in the conversation and end the turn. Use it for a short answer, including after one small action or a memory change, and state only what tool results confirmed.",
  parameters: {
    message: boundedText(
      2000,
      "The answer to post, in 2 to 5 sentences of markdown, written for everyone in the circle.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Reply")
  .annotate(InvocationStatus, { invoking: "Writing a reply", invoked: "Wrote a reply" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const StartRun = Tool.make("StartRun", {
  description:
    "Hand the request to a run that does the work, and end the turn. Use it when the request needs more than one change in a connected app, more than two memory changes, anything touching code or a repository, or more than a short answer.",
  parameters: {
    acknowledgement: boundedText(
      200,
      'One short sentence posted above the run, saying what it will do, for example "Starting a run to draft the incident timeline."',
    ),
    brief: boundedText(
      4000,
      "Everything the run needs to do the work: the goal, the specifics from the request and the conversation, and what finished looks like.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Start Run")
  .annotate(InvocationStatus, { invoking: "Starting a run", invoked: "Started a run" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const StartDecision = Tool.make("StartDecision", {
  description:
    "Start a Decision for this conversation and end the turn. Use it only when someone asks to decide, resolve or settle what the conversation has agreed.",
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Start Decision")
  .annotate(InvocationStatus, { invoking: "Starting a decision", invoked: "Started a decision" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const StayQuiet = Tool.make("StayQuiet", {
  description:
    "Post nothing and end the turn. Use it only when the latest reply in your thread is plainly meant for a teammate rather than for you.",
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Stay Quiet")
  .annotate(InvocationStatus, { invoking: "Staying quiet", invoked: "Stayed quiet" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const OutcomeToolkit = Toolkit.make(Reply, StartRun, StartDecision, StayQuiet);

export const outcomeToolNames = ({ mode, decisions }: OutcomeToolsOptions) =>
  Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
    [Reply.name, StartRun.name],
    decisions ? [StartDecision.name] : [],
    mode === "implicit" ? [StayQuiet.name] : [],
  ]);

export const makeOutcomeTools = Effect.fn("circleAgent.makeOutcomeTools")(function* (
  options: OutcomeToolsOptions,
) {
  const runtime = yield* Effect.runtime<never>();

  const recorded = yield* Ref.make(Option.none<CircleAgentChoice>());
  const included = outcomeToolNames(options);

  const record = (choice: CircleAgentChoice) =>
    Ref.modify(
      recorded,
      (current): readonly [typeof OutcomeRecorded.Type, Option.Option<CircleAgentChoice>] =>
        Option.match(current, {
          onNone: () =>
            [{ recorded: true, message: RECORDED_MESSAGE }, Option.some(choice)] as const,
          onSome: () => [{ recorded: false, message: ALREADY_ENDED_MESSAGE }, current] as const,
        }),
    );

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: OutcomeToolkit,
    runtime,
    transformToolEffect: identity,
  }).pipe(
    Effect.provide(
      OutcomeToolkit.toLayer(
        Effect.succeed({
          Reply: ({ message }) => record(CircleAgentChoice.Reply({ message })),
          StartRun: ({ acknowledgement, brief }) =>
            record(CircleAgentChoice.StartRun({ acknowledgement, brief })),
          StartDecision: () => record(CircleAgentChoice.StartDecision()),
          StayQuiet: () => record(CircleAgentChoice.StayQuiet()),
        } satisfies Toolkit.HandlersFrom<(typeof OutcomeToolkit)["tools"]>),
      ),
    ),
  );

  return {
    tools: Record.filter(tools, (_, name) => Array.contains(included, name)),
    choice: Ref.get(recorded),
  };
});
