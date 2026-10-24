import { Array, Option, pipe, Schema } from "effect";

export const CIRCLE_AGENT_LEVELS = ["mentions", "low", "medium", "high"] as const;

export const CircleAgentLevelSchema = Schema.Literal(...CIRCLE_AGENT_LEVELS);

export type CircleAgentLevel = typeof CircleAgentLevelSchema.Type;

interface EffectiveCircleAgentLevelOptions {
  stored: CircleAgentLevel | null;
  visibility: "public" | "private";
  external: boolean;
  connected: boolean;
}

export const effectiveCircleAgentLevel = ({
  stored,
  visibility,
  external,
  connected,
}: EffectiveCircleAgentLevelOptions): CircleAgentLevel => {
  if (external || connected) return "mentions";
  if (stored !== null) return stored;
  if (visibility === "public") return "medium";
  return "low";
};

export const lowerCircleAgentLevel = (level: CircleAgentLevel, steps: number) =>
  pipe(
    CIRCLE_AGENT_LEVELS,
    Array.get(Math.max(0, CIRCLE_AGENT_LEVELS.indexOf(level) - Math.max(0, steps))),
    Option.getOrElse(() => level),
  );
