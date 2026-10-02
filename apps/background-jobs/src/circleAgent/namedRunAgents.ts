import type { CircleRunAgent } from "./writeTypes";
import { ConversationType } from "@reintersect/database";
import { Array } from "effect";
import { CircleRunAgentSchema } from "./writeTypes";

interface RunAgentMention {
  readonly name: string;
  readonly pattern: RegExp;
}

const RUN_AGENT_MENTIONS = {
  [ConversationType.claudeCode]: { name: "Claude Code", pattern: /\bclaude[\s-]?code\b/i },
  [ConversationType.codex]: { name: "Codex", pattern: /\bcodex\b/i },
} satisfies Record<CircleRunAgent, RunAgentMention>;

export const namedRunAgents = (text: string) =>
  Array.filter(CircleRunAgentSchema.literals, (agent) =>
    RUN_AGENT_MENTIONS[agent].pattern.test(text),
  );

export const unnamedRunAgentMessage = (agents: ReadonlyArray<CircleRunAgent>) => {
  const names = Array.map(agents, (agent) => RUN_AGENT_MENTIONS[agent].name);

  return `The request names ${Array.join(names, " and ")}, so nothing was recorded yet. Call StartRun again with agent set to ${Array.join(agents, " or ")} if the member wants ${Array.join(names, " or ")} to do this work, or without agent if they do not.`;
};
