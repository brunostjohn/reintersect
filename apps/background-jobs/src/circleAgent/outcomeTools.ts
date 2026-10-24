import type { Tool, Toolkit } from "@effect/ai";
import type { CircleAgentTrigger } from "@reintersect/database/generatedClient";
import type { StagedCall } from "./callTypes";
import type { CircleAgentEmoji } from "./contextTypes";
import type { SlowConnectionItem } from "./ledgerTypes";
import type { OutcomeRecorded } from "./outcomeToolkit";
import type { CircleRunAgent } from "./writeTypes";
import { ConversationType } from "@reintersect/database";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { Array, Data, Effect, identity, Match, Option, Record, Ref } from "effect";
import { proseFeedback, proseViolations } from "#voice/check";
import { citationRefusal, citationVerdict } from "./citationGuard";
import { SLOW_APP_ACKNOWLEDGEMENT } from "./copy";
import { isLongReply } from "./longReply";
import { type CircleAgentOutcomeName, circleAgentModeTraits, offersOutcome } from "./modes";
import { unnamedRunAgentMessage } from "./namedRunAgents";
import {
  OpenSharedConversation,
  OutcomeToolkit,
  Reply,
  StartChat,
  StartRun,
} from "./outcomeToolkit";
import { reactionKeyFor } from "./reactionKey";
import { continuedBrief } from "./slowCalls";
import { guardVisualReply } from "./visualReply";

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
  OpenSharedConversation: { readonly title: string; readonly opener: string };
  StayQuiet: Record.ReadonlyRecord<never, never>;
}>;

export const CircleAgentChoice = Data.taggedEnum<CircleAgentChoice>();

export type CircleAgentChatOffer = "unavailable" | "none" | "ready";

export interface OutcomeToolNamesOptions {
  readonly mode: CircleAgentTrigger;
  readonly decisions: boolean;
  readonly handoff: CircleAgentChatOffer;
  readonly memberSubscription?: boolean;
}

export interface MakeOutcomeToolsOptions extends OutcomeToolNamesOptions {
  readonly emoji: Pick<CircleAgentEmoji, "cap" | "usable">;
  readonly limitReached: Effect.Effect<boolean>;
  readonly request: string;
  readonly requestAsks: boolean;
  readonly requestNamesAgents: ReadonlyArray<CircleRunAgent>;
  readonly citations?: ReadonlyArray<string>;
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

const CONTINUES_IN_RUN_MESSAGE =
  "A connected app is still working on this request, so it continues in a run and nothing was posted. Call StartRun with an acknowledgement that says you are continuing in a run.";

const UNKNOWN_EMOJI_MESSAGE =
  "That emoji is not available here, so nothing was recorded. Use a unicode emoji, a standard shortcode such as :thumbsup:, or a custom emoji this circle can use.";

const OUTCOME_TOOL_ORDER: ReadonlyArray<CircleAgentOutcomeName> = [
  "Reply",
  "React",
  "StartChat",
  "StartRun",
  "StartDecision",
  "OpenSharedConversation",
  "StayQuiet",
];

export const outcomeToolNames = ({
  mode,
  decisions,
  handoff,
  memberSubscription = true,
}: OutcomeToolNamesOptions) => {
  const traits = circleAgentModeTraits(mode);
  const available = (name: CircleAgentOutcomeName) =>
    Match.value(name).pipe(
      Match.when("StartChat", () => handoff !== "unavailable" && memberSubscription),
      Match.when("StartRun", () => memberSubscription),
      Match.when("StartDecision", () => decisions),
      Match.orElse(() => true),
    );

  const names: ReadonlyArray<string> = Array.filter(
    OUTCOME_TOOL_ORDER,
    (name) => offersOutcome(traits, name) && available(name),
  );

  return names;
};

interface OutcomeState {
  readonly recorded: Option.Option<CircleAgentChoice>;
  readonly pending: Option.Option<CircleAgentChoice>;
  readonly agentNudged: boolean;
  readonly citationMissed: boolean;
  readonly slowCalls: ReadonlyArray<SlowConnectionItem>;
}

const INITIAL_STATE: OutcomeState = {
  recorded: Option.none(),
  pending: Option.none(),
  agentNudged: false,
  citationMissed: false,
  slowCalls: [],
};

type OutcomeDecision = (current: OutcomeState) => readonly [OutcomeRecorded, OutcomeState];

const ALREADY_ENDED: OutcomeRecorded = { recorded: false, message: ALREADY_ENDED_MESSAGE };

const CONTINUES_IN_RUN: OutcomeRecorded = { recorded: false, message: CONTINUES_IN_RUN_MESSAGE };

interface RequireCitationOptions {
  readonly text: string;
  readonly toolName: string;
  readonly proceed: Effect.Effect<OutcomeRecorded>;
}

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

  const settleOutcome = (decide: OutcomeDecision) =>
    Ref.modify(state, (current) =>
      Option.isSome(current.recorded) ? ([ALREADY_ENDED, current] as const) : decide(current),
    );

  const settle = (decide: OutcomeDecision) =>
    settleOutcome((current) =>
      Array.isNonEmptyReadonlyArray(current.slowCalls)
        ? ([CONTINUES_IN_RUN, current] as const)
        : decide(current),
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

  const startRun = ({ acknowledgement, brief, agent }: Tool.Parameters<typeof StartRun>) =>
    settleOutcome((current) => {
      const choice = CircleAgentChoice.StartRun({
        acknowledgement,
        brief: continuedBrief(brief, current.slowCalls),
        agent: agent ?? ConversationType.reintersect,
      });

      return agent === undefined &&
        Array.isNonEmptyReadonlyArray(options.requestNamesAgents) &&
        !current.agentNudged
        ? ([
            { recorded: false, message: unnamedRunAgentMessage(options.requestNamesAgents) },
            { ...current, pending: Option.some(choice), agentNudged: true },
          ] as const)
        : ([
            { recorded: true, message: RECORDED_MESSAGE },
            { ...current, recorded: Option.some(choice) },
          ] as const);
    });

  const requireCitation = ({ text, toolName, proceed }: RequireCitationOptions) =>
    Effect.flatMap(Ref.get(state), ({ citationMissed }) =>
      Match.value(
        citationVerdict({
          text,
          citations: Option.fromNullable(options.citations),
          missedBefore: citationMissed,
        }),
      ).pipe(
        Match.when("cited", () => proceed),
        Match.when("retry", (verdict) =>
          settle(
            (current) =>
              [citationRefusal(verdict, toolName), { ...current, citationMissed: true }] as const,
          ),
        ),
        Match.when("quiet", (verdict) =>
          settle(
            (current) =>
              [
                citationRefusal(verdict, toolName),
                { ...current, recorded: Option.some(CircleAgentChoice.StayQuiet()) },
              ] as const,
          ),
        ),
        Match.exhaustive,
      ),
    );

  const handOffSlowCall = (items: ReadonlyArray<SlowConnectionItem>) =>
    Ref.modify(state, (current) =>
      runsOffered && Option.isNone(current.recorded)
        ? ([true, { ...current, slowCalls: Array.appendAll(current.slowCalls, items) }] as const)
        : ([false, current] as const),
    );

  const tools = yield* effectToolkitToAiSdkToolset({
    toolkit: OutcomeToolkit,
    runtime,
    transformToolEffect: identity,
  }).pipe(
    Effect.provide(
      OutcomeToolkit.toLayer(
        Effect.succeed({
          Reply: ({ message }) =>
            requireCitation({
              text: message,
              toolName: Reply.name,
              proceed: guardVisualReply({
                message,
                state,
                pending: CircleAgentChoice.Reply({ message }),
                reply: reply(message),
              }),
            }),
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
          OpenSharedConversation: ({ title, opener }) =>
            requireCitation({
              text: opener,
              toolName: OpenSharedConversation.name,
              proceed: guardVisualReply({
                message: opener,
                state,
                pending: CircleAgentChoice.OpenSharedConversation({ title, opener }),
                reply: draft({
                  choice: CircleAgentChoice.OpenSharedConversation({ title, opener }),
                  text: opener,
                  toolName: OpenSharedConversation.name,
                  message: RECORDED_MESSAGE,
                }),
              }),
            }),
          StayQuiet: () => record(CircleAgentChoice.StayQuiet()),
        } satisfies Toolkit.HandlersFrom<(typeof OutcomeToolkit)["tools"]>),
      ),
    ),
  );

  return {
    tools: Record.filter(tools, (_, name) => Array.contains(included, name)),
    choice: Ref.get(state).pipe(
      Effect.map(({ recorded, pending, slowCalls }) =>
        Option.orElse(recorded, () =>
          Array.match(slowCalls, {
            onEmpty: () => pending,
            onNonEmpty: (calls) =>
              Option.some(
                CircleAgentChoice.StartRun({
                  acknowledgement: SLOW_APP_ACKNOWLEDGEMENT,
                  brief: continuedBrief(options.request, calls),
                  agent: ConversationType.reintersect,
                }),
              ),
          }),
        ),
      ),
    ),
    handOffSlowCall,
  };
});
