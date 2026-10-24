import type { CircleAgentLoadedContext } from "./turnRunTypes";
import type { CircleAgentPlan } from "./turnState";
import { Match, Option } from "effect";
import { CircleAgentHandoff } from "./contextTypes";
import { CircleAgentChoice } from "./outcomeTools";
import { CircleAgentTurnEnding } from "./turnOutcomeTypes";

export const endingFromChoice = (choice: Option.Option<CircleAgentChoice>, exhausted: boolean) =>
  Option.match(choice, {
    onSome: (chosen) => CircleAgentTurnEnding.Chose({ choice: chosen }),
    onNone: () => (exhausted ? CircleAgentTurnEnding.Exhausted() : CircleAgentTurnEnding.Silent()),
  });

const planForChoice = (choice: CircleAgentChoice) =>
  CircleAgentChoice.$match(choice, {
    Reply: ({ message }) => Option.some<CircleAgentPlan>({ kind: "answer", message }),
    React: ({ key }) => Option.some<CircleAgentPlan>({ kind: "react", key }),
    StartChat: ({ message, origin }) =>
      Option.some<CircleAgentPlan>({ kind: "chat", message, origin }),
    ScheduleCall: ({ message, call }) =>
      Option.some<CircleAgentPlan>({ kind: "call", message, call }),
    StartRun: ({ acknowledgement, brief, agent }) =>
      Option.some<CircleAgentPlan>({ kind: "run", acknowledgement, brief, agent }),
    StartDecision: () => Option.some<CircleAgentPlan>({ kind: "decision" }),
    OpenSharedConversation: ({ title, opener }) =>
      Option.some<CircleAgentPlan>({ kind: "open", title, opener }),
    StayQuiet: () => Option.none<CircleAgentPlan>(),
  });

export const planForEnding = (ending: CircleAgentTurnEnding) =>
  Match.value(ending).pipe(
    Match.tag("Chose", ({ choice }) => planForChoice(choice)),
    Match.tag("Moved", ({ chatId }) => Option.some<CircleAgentPlan>({ kind: "pointer", chatId })),
    Match.orElse(() => Option.none<CircleAgentPlan>()),
  );

const chose = (choice: CircleAgentChoice) => CircleAgentTurnEnding.Chose({ choice });

export const endingFromPlan = (plan: CircleAgentPlan) =>
  Match.value(plan).pipe(
    Match.discriminatorsExhaustive("kind")({
      answer: ({ message }) => chose(CircleAgentChoice.Reply({ message })),
      react: ({ key }) => chose(CircleAgentChoice.React({ key })),
      chat: ({ message, origin }) => chose(CircleAgentChoice.StartChat({ message, origin })),
      call: ({ message, call }) => chose(CircleAgentChoice.ScheduleCall({ message, call })),
      run: ({ acknowledgement, brief, agent }) =>
        chose(CircleAgentChoice.StartRun({ acknowledgement, brief, agent })),
      decision: () => chose(CircleAgentChoice.StartDecision()),
      open: ({ title, opener }) =>
        chose(CircleAgentChoice.OpenSharedConversation({ title, opener })),
      pointer: ({ chatId }) => CircleAgentTurnEnding.Moved({ chatId }),
    }),
  );

export const movedEnding = ({ handoff }: CircleAgentLoadedContext) =>
  CircleAgentHandoff.$match(handoff, {
    Moved: ({ chatId }) => Option.some(CircleAgentTurnEnding.Moved({ chatId })),
    None: () => Option.none<CircleAgentTurnEnding>(),
    Ready: () => Option.none<CircleAgentTurnEnding>(),
  });
