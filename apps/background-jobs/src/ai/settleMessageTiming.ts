import type { AgentMessageTiming, AgentUIMessage } from "#exports/ai/index";
import { Array } from "effect";

const closeLastStep = (timing: AgentMessageTiming, finishedAt: number) =>
  Array.modify(timing.steps, timing.steps.length - 1, (step) =>
    step.finishedAt > step.startedAt ? step : { ...step, finishedAt },
  );

export const settleMessageTiming = (
  message: AgentUIMessage,
  finishedAt: number,
): AgentUIMessage => {
  const timing = message.metadata?.timing;

  if (timing === undefined) return message;

  return {
    ...message,
    metadata: {
      ...message.metadata,
      timing: {
        ...timing,
        finishedAt: timing.finishedAt ?? finishedAt,
        steps: closeLastStep(timing, finishedAt),
      },
    },
  };
};
