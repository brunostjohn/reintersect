import type { AgentMessageTiming, AgentStepTiming } from "./types";
import { assertCuid2Shape } from "./types";

export const stepStart = (startedAt?: number) => ({
  type: "step-start" as const,
  ...(startedAt !== undefined && { startedAt }),
});

export const textPart = (text: string) => ({ type: "text" as const, state: "done" as const, text });

export const streamingTextPart = (text: string) => ({
  type: "text" as const,
  state: "streaming" as const,
  text,
});

interface StepTimingsOptions {
  startedAt: number;
  steps: number;
  stepMs: number;
}

export const stepTimings = ({ startedAt, steps, stepMs }: StepTimingsOptions): AgentStepTiming[] =>
  Array.from({ length: steps }, (_unused, step) => ({
    startedAt: startedAt + step * stepMs * 2,
    finishedAt: startedAt + step * stepMs * 2 + stepMs,
  }));

interface MessageTimingOptions {
  startedAt: number;
  steps: number;
  stepMs: number;
}

export const messageTiming = ({
  startedAt,
  steps,
  stepMs,
}: MessageTimingOptions): AgentMessageTiming => {
  const stepList = stepTimings({ startedAt, steps, stepMs });

  return {
    startedAt,
    finishedAt: stepList.at(-1)?.finishedAt ?? startedAt,
    steps: stepList,
  };
};

interface AssistantMessageOptions<Part> {
  id: string;
  parts: Part[];
  timing?: AgentMessageTiming;
}

export const assistantMessage = <Part>({ id, parts, timing }: AssistantMessageOptions<Part>) => ({
  id: assertCuid2Shape(id),
  role: "assistant" as const,
  parts,
  metadata: timing === undefined ? {} : { timing },
});

export const untimedAssistantMessage = <Part>(id: string, parts: Part[]) => ({
  id: assertCuid2Shape(id),
  role: "assistant" as const,
  parts,
});
