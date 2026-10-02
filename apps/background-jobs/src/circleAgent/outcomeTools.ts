import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { StagedCall } from "./callTypes";
import type { CircleAgentEmoji } from "./contextTypes";
import type { CircleRunAgent } from "./writeTypes";
import { Tool, Toolkit } from "@effect/ai";
import { ConversationType } from "@reintersect/database";
import { effectToolkitToAiSdkToolset, InvocationStatus } from "@reintersect/effect/ai";
import { Array, Data, Effect, identity, Match, Option, Record, Ref, Schema } from "effect";
import { proseFeedback, proseViolations } from "#voice/check";
import { isLongReply } from "./longReply";
import { unnamedRunAgentMessage } from "./namedRunAgents";
import { reactionKeyFor } from "./reactionKey";
import { CircleRunAgentSchema } from "./writeTypes";

export type CircleAgentChatOrigin = "requested" | "converted";

export type CircleAgentChoice = Data.TaggedEnum<{
  Reply: { readonly message: string };
  React: { readonly key: string };
  StartChat: { readonly message: string; readonly origin: CircleAgentChatOrigin };
  ScheduleCall: { readonly message: string; readonly call: StagedCall };
  StartRun: {
    readonly acknowledgement: string;
    readonly brief: string;
    readonly agent: ConversationType;
  };
  StartDecision: Record.ReadonlyRecord<never, never>;
  StayQuiet: Record.ReadonlyRecord<never, never>;
}>;

export const CircleAgentChoice = Data.taggedEnum<CircleAgentChoice>();

export type CircleAgentChatOffer = "unavailable" | "none" | "ready";

export interface OutcomeToolNamesOptions {
  readonly mode: CircleAgentTrigger;
  readonly decisions: boolean;
  readonly handoff: CircleAgentChatOffer;
}

export interface MakeOutcomeToolsOptions extends OutcomeToolNamesOptions {
  readonly emoji: Pick<CircleAgentEmoji, "cap" | "usable">;
  readonly limitReached: Effect.Effect<boolean>;
  readonly requestAsks: boolean;
  readonly requestNamesAgents: ReadonlyArray<CircleRunAgent>;
}

export const withStagedCall = (
  choice: Option.Option<CircleAgentChoice>,
  staged: Option.Option<StagedCall>,
) =>
  Option.map(choice, (chosen) =>
    Option.match(staged, {
      onNone: () => chosen,
      onSome: (call) =>
        Match.value(chosen).pipe(
          Match.tag("Reply", ({ message }) => CircleAgentChoice.ScheduleCall({ message, call })),
          Match.when({ _tag: "StartChat", origin: "converted" }, ({ message }) =>
            CircleAgentChoice.ScheduleCall({ message, call }),
          ),
          Match.orElse(() => chosen),
        ),
    }),
  );

const RECORDED_MESSAGE = "Recorded. This turn ends here, so call no more tools.";

const QUESTION_REACTION_MESSAGE =
  "This message asks a question, so a reaction alone would skip it. Nothing was posted. Answer it with Reply.";

const LIMIT_HANDOFF_MESSAGE =
  "This turn reached its limit of changes, so nothing was posted. Call StartRun with a brief that says what you already changed and what is still left to do.";

const CONVERTED_MESSAGE =
  "Recorded. Your answer is long, so it continues in a new chat and this thread gets a link to it. This turn ends here, so call no more tools.";

const ALREADY_ENDED_MESSAGE =
  "This turn already ended with an earlier outcome, so this call changed nothing. Call no more tools.";

const UNKNOWN_EMOJI_MESSAGE =
  "That emoji is not available here, so nothing was recorded. Use a unicode emoji, a standard shortcode such as :thumbsup:, or a custom emoji this circle can use.";

const OutcomeRecorded = Schema.Struct({ recorded: Schema.Boolean, message: Schema.String });

type OutcomeRecorded = typeof OutcomeRecorded.Type;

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

const React = Tool.make("React", {
  description:
    "React with one emoji to the message that started this turn, post nothing, and end the turn. Use it only when a reply in your thread thanks or praises you, or a mention is pure thanks or acknowledgement, never instead of an answer.",
  parameters: {
    emoji: boundedText(
      64,
      "One emoji: a unicode emoji character, a standard shortcode such as :thumbsup:, or the name of a custom emoji this circle can use.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "React")
  .annotate(InvocationStatus, { invoking: "Reacting", invoked: "Reacted" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const StartChat = Tool.make("StartChat", {
  description:
    "Move this thread into a new chat with you, put your answer there, and end the turn. The thread gets one short line with a link to the chat. Use it only when someone asks to continue in a chat.",
  parameters: {
    message: boundedText(
      4000,
      "Your answer to the request in markdown. It becomes your first message in the new chat.",
    ),
  },
  success: OutcomeRecorded,
})
  .annotate(Tool.Title, "Start Chat")
  .annotate(InvocationStatus, { invoking: "Starting a chat", invoked: "Started a chat" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const StartRun = Tool.make("StartRun", {
  description:
    "Hand the request to a run that does the work, and end the turn. Use it when the request needs more than one change in a connected app, more than two memory changes, anything touching code or a repository, or more than a short answer. Use it as well whenever the member asks for Claude Code or Codex to do the work.",
  parameters: {
    acknowledgement: boundedText(
      200,
      'One short sentence posted above the run, saying what it will do, for example "Starting a run to draft the incident timeline."',
    ),
    brief: boundedText(
      4000,
      "Everything the run needs to do the work: the goal, the specifics from the request and the conversation, and what finished looks like.",
    ),
    agent: Schema.optional(
      CircleRunAgentSchema.pipe(
        Schema.annotations({
          description:
            "Who does the run. Set it only when the member explicitly asks for Claude Code (claudeCode) or Codex (codex) to do this work. Leave it out otherwise, and Reintersect does the run.",
        }),
      ),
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

const OutcomeToolkit = Toolkit.make(Reply, React, StartChat, StartRun, StartDecision, StayQuiet);

export const outcomeToolNames = ({ mode, decisions, handoff }: OutcomeToolNamesOptions) =>
  Match.value(mode).pipe(
    Match.when("checkBack", () => [Reply.name, StayQuiet.name]),
    Match.orElse(() =>
      Array.flatten<ReadonlyArray<ReadonlyArray<string>>>([
        [Reply.name, React.name],
        handoff === "unavailable" ? [] : [StartChat.name],
        [StartRun.name],
        decisions ? [StartDecision.name] : [],
        mode === "implicit" ? [StayQuiet.name] : [],
      ]),
    ),
  );

interface OutcomeState {
  readonly recorded: Option.Option<CircleAgentChoice>;
  readonly pending: Option.Option<CircleAgentChoice>;
  readonly agentNudged: boolean;
}

const INITIAL_STATE: OutcomeState = {
  recorded: Option.none(),
  pending: Option.none(),
  agentNudged: false,
};

const ALREADY_ENDED: OutcomeRecorded = { recorded: false, message: ALREADY_ENDED_MESSAGE };

interface DraftOptions {
  readonly choice: CircleAgentChoice;
  readonly text: string;
  readonly toolName: string;
  readonly message: string;
}

const rewriteMessage = (feedback: string, toolName: string) =>
  `Nothing was posted yet. Rewrite the message with these fixes and call ${toolName} again.\n${feedback}`;

export const makeOutcomeTools = Effect.fn("circleAgent.makeOutcomeTools")(function* (
  options: MakeOutcomeToolsOptions,
) {
  const runtime = yield* Effect.runtime<never>();

  const state = yield* Ref.make(INITIAL_STATE);
  const included = outcomeToolNames(options);
  const converts = options.handoff === "ready" && Array.contains(included, StartChat.name);
  const runsOffered = Array.contains(included, StartRun.name);

  const settle = (decide: (current: OutcomeState) => readonly [OutcomeRecorded, OutcomeState]) =>
    Ref.modify(state, (current) =>
      Option.isSome(current.recorded) ? ([ALREADY_ENDED, current] as const) : decide(current),
    );

  const record = (choice: CircleAgentChoice) =>
    settle(
      (current) =>
        [
          { recorded: true, message: RECORDED_MESSAGE },
          { ...current, recorded: Option.some(choice) },
        ] as const,
    );

  const draft = ({ choice, text, toolName, message }: DraftOptions) =>
    settle((current) => {
      const violations = proseViolations(text, { emojiCap: options.emoji.cap });

      return Array.isNonEmptyReadonlyArray(violations) && Option.isNone(current.pending)
        ? ([
            { recorded: false, message: rewriteMessage(proseFeedback(violations), toolName) },
            { ...current, pending: Option.some(choice) },
          ] as const)
        : ([
            { recorded: true, message },
            { ...current, recorded: Option.some(choice) },
          ] as const);
    });

  const handOffAtLimit = (message: string) =>
    settle(
      (current) =>
        [
          { recorded: false, message: LIMIT_HANDOFF_MESSAGE },
          {
            ...current,
            pending: Option.orElse(current.pending, () =>
              Option.some(CircleAgentChoice.Reply({ message })),
            ),
          },
        ] as const,
    );

  const answer = (message: string) =>
    converts && isLongReply(message)
      ? draft({
          choice: CircleAgentChoice.StartChat({ message, origin: "converted" }),
          text: message,
          toolName: Reply.name,
          message: CONVERTED_MESSAGE,
        })
      : draft({
          choice: CircleAgentChoice.Reply({ message }),
          text: message,
          toolName: Reply.name,
          message: RECORDED_MESSAGE,
        });

  const reply = (message: string) =>
    Effect.flatMap(options.limitReached, (reached) =>
      reached && runsOffered ? handOffAtLimit(message) : answer(message),
    );

  const reactWith = (emoji: string) =>
    Option.match(reactionKeyFor({ usable: options.emoji.usable, input: emoji }), {
      onNone: () =>
        settle(
          (current) => [{ recorded: false, message: UNKNOWN_EMOJI_MESSAGE }, current] as const,
        ),
      onSome: (key) => record(CircleAgentChoice.React({ key })),
    });

  const react = (emoji: string) =>
    options.requestAsks
      ? settle(
          (current) => [{ recorded: false, message: QUESTION_REACTION_MESSAGE }, current] as const,
        )
      : reactWith(emoji);

  const startRun = ({ acknowledgement, brief, agent }: Tool.Parameters<typeof StartRun>) => {
    const choice = CircleAgentChoice.StartRun({
      acknowledgement,
      brief,
      agent: agent ?? ConversationType.reintersect,
    });

    return settle((current) =>
      agent === undefined &&
      Array.isNonEmptyReadonlyArray(options.requestNamesAgents) &&
      !current.agentNudged
        ? ([
            { recorded: false, message: unnamedRunAgentMessage(options.requestNamesAgents) },
            { ...current, pending: Option.some(choice), agentNudged: true },
          ] as const)
        : ([
            { recorded: true, message: RECORDED_MESSAGE },
            { ...current, recorded: Option.some(choice) },
          ] as const),
    );
  };

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: OutcomeToolkit,
    runtime,
    transformToolEffect: identity,
  }).pipe(
    Effect.provide(
      OutcomeToolkit.toLayer(
        Effect.succeed({
          Reply: ({ message }) => reply(message),
          React: ({ emoji }) => react(emoji),
          StartChat: ({ message }) =>
            draft({
              choice: CircleAgentChoice.StartChat({ message, origin: "requested" }),
              text: message,
              toolName: StartChat.name,
              message: RECORDED_MESSAGE,
            }),
          StartRun: startRun,
          StartDecision: () => record(CircleAgentChoice.StartDecision()),
          StayQuiet: () => record(CircleAgentChoice.StayQuiet()),
        } satisfies Toolkit.HandlersFrom<(typeof OutcomeToolkit)["tools"]>),
      ),
    ),
  );

  return {
    tools: Record.filter(tools, (_, name) => Array.contains(included, name)),
    choice: Ref.get(state).pipe(
      Effect.map(({ recorded, pending }) => Option.orElse(recorded, () => pending)),
    ),
  };
});
