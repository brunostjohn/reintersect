import type { HarnessAgentAction, HarnessAgentTarget, HarnessStep, HarnessToolPart } from "./types";
import { Array, Option, Predicate, Schema } from "effect";
import { nonBlank, settledOutput } from "./harnessSteps";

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
  targetsTruncated: Flag,
  message: Text,
});

const AgentState = Schema.Struct({ agentId: Text, status: Text, message: Text });

const CodexAgentOutput = Schema.Struct({
  timedOut: Flag,
  agents: Schema.optional(Schema.Array(AgentState)),
  agentsTruncated: Flag,
});

const presentIds = (ids: ReadonlyArray<string | null | undefined>) =>
  Array.dedupe(Array.filterMap(ids, (id) => Option.fromNullable(nonBlank(id))));

const decodedOutput = <A, I>(part: HarnessToolPart, schema: Schema.Schema<A, I>) =>
  Option.getOrUndefined(Option.flatMap(settledOutput(part), Schema.decodeUnknownOption(schema)));

const targetOf = (
  agents: ReadonlyArray<typeof AgentState.Type>,
  agentId: string,
): HarnessAgentTarget => {
  const state = Option.getOrUndefined(
    Array.findFirst(agents, (agent) => agent.agentId === agentId),
  );

  return {
    agentIds: [agentId],
    status: nonBlank(state?.status),
    reply: nonBlank(state?.message),
  };
};

export const sendMessageStep = (part: HarnessToolPart): HarnessStep => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(SendMessageInput)(part.input));
  const output = decodedOutput(part, SendMessageOutput);
  const message = input?.message;
  const undelivered = output?.success === false;

  return {
    kind: "agentCall",
    action: "message",
    targets: [{ agentIds: presentIds([output?.pin?.id, output?.resumedAgentId, input?.to]) }],
    truncated: false,
    message: Predicate.isString(message) ? nonBlank(message) : undefined,
    undelivered,
    reason: undelivered ? nonBlank(output?.message) : undefined,
    timedOut: false,
  };
};

export const codexAgentStep = (part: HarnessToolPart, action: HarnessAgentAction): HarnessStep => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(CodexAgentInput)(part.input));
  const output = decodedOutput(part, CodexAgentOutput);
  const agents = output?.agents ?? [];
  const named = presentIds([...(input?.targets ?? []), input?.target]);
  const agentIds =
    named.length > 0 ? named : presentIds(Array.map(agents, (agent) => agent.agentId));

  return {
    kind: "agentCall",
    action,
    targets: Array.map(agentIds, (agentId) => targetOf(agents, agentId)),
    truncated: input?.targetsTruncated === true || output?.agentsTruncated === true,
    message: action === "message" ? nonBlank(input?.message) : undefined,
    undelivered: false,
    timedOut: action === "wait" && output?.timedOut === true,
  };
};
