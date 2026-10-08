import type {
  HarnessAgentAction,
  HarnessAgentTarget,
  HarnessStep,
  HarnessToolSource,
} from "./types";
import { Array, Option, Predicate, Schema } from "effect";
import { decodedOf, nonBlank, settledOutput } from "./harnessSteps";

const Text = Schema.optional(Schema.NullOr(Schema.String));

const Flag = Schema.optional(Schema.NullOr(Schema.Boolean));

const SendMessageInput = Schema.Struct({ to: Text, message: Schema.optional(Schema.Unknown) });

const SendMessageOutput = Schema.Struct({
  success: Flag,
  message: Text,
  resumedAgentId: Text,
  pin: Schema.optional(Schema.NullOr(Schema.Struct({ id: Text }))),
});

const CodexAgentInput = Schema.Struct({
  target: Text,
  targets: Schema.optional(Schema.Array(Schema.String)),
  message: Text,
});

const AgentState = Schema.Struct({ agentId: Text, status: Text, message: Text });

const CodexAgentOutput = Schema.Struct({
  timedOut: Flag,
  agents: Schema.optional(Schema.Array(AgentState)),
});

export const CODEX_AGENT_ACTIONS: Readonly<Record<string, HarnessAgentAction>> = {
  send_input: "message",
  wait_agent: "wait",
  close_agent: "close",
  resume_agent: "resume",
};

const presentIds = (ids: readonly (string | null | undefined)[]) =>
  Array.dedupe(Array.filterMap(ids, (id) => Option.fromNullable(nonBlank(id))));

const outputOf = <A, I>(part: HarnessToolSource, schema: Schema.Schema<A, I>) =>
  Option.getOrUndefined(Option.flatMap(settledOutput(part), Schema.decodeUnknownOption(schema)));

const targetOf = (
  agents: readonly (typeof AgentState.Type)[],
  agentId: string,
): HarnessAgentTarget => {
  const state = Option.getOrUndefined(
    Array.findFirst(agents, (agent) => agent.agentId === agentId),
  );

  return { agentId, status: nonBlank(state?.status), reply: nonBlank(state?.message) };
};

export const sendMessageStep = (part: HarnessToolSource): HarnessStep => {
  const input = decodedOf(SendMessageInput, part.input);
  const output = outputOf(part, SendMessageOutput);
  const message = input?.message;
  const undelivered = output?.success === false;

  return {
    kind: "agentCall",
    action: "message",
    targets: Array.take(
      Array.map(presentIds([output?.pin?.id, output?.resumedAgentId, input?.to]), (agentId) => ({
        agentId,
      })),
      1,
    ),
    message: Predicate.isString(message) ? nonBlank(message) : undefined,
    undelivered,
    reason: undelivered ? nonBlank(output?.message) : undefined,
    timedOut: false,
  };
};

export const codexAgentStep = (
  part: HarnessToolSource,
  action: HarnessAgentAction,
): HarnessStep => {
  const input = decodedOf(CodexAgentInput, part.input);
  const output = outputOf(part, CodexAgentOutput);
  const agents = output?.agents ?? [];
  const named = presentIds([...(input?.targets ?? []), input?.target]);
  const agentIds =
    named.length > 0 ? named : presentIds(Array.map(agents, (agent) => agent.agentId));

  return {
    kind: "agentCall",
    action,
    targets: Array.map(agentIds, (agentId) => targetOf(agents, agentId)),
    message: action === "message" ? nonBlank(input?.message) : undefined,
    undelivered: false,
    timedOut: action === "wait" && output?.timedOut === true,
  };
};
