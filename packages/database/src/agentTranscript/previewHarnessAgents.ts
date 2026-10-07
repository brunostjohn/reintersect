import type { HarnessChainToolName } from "#agentTranscript/harnessTools";
import type {
  TranscriptPreviewDecoder,
  TranscriptToolPayload,
  TranscriptToolPayloadSource,
} from "#agentTranscript/types";
import { Array, Option, Schema } from "effect";
import {
  OptionalFlag,
  OptionalText,
  slimPayload,
  truncatePreviewText,
} from "#agentTranscript/previewFields";

const AGENT_PREVIEW_LIMIT = 10;

const AGENT_REPLY_PREVIEW_LENGTH = 200;

const AgentReply = Schema.transform(Schema.String, Schema.String, {
  strict: true,
  decode: (text) => truncatePreviewText(text, AGENT_REPLY_PREVIEW_LENGTH),
  encode: (text) => text,
});

const SubagentInput = Schema.Struct({
  description: OptionalText,
  subagent_type: OptionalText,
  run_in_background: OptionalFlag,
});

const SubagentOutput = Schema.Struct({
  status: OptionalText,
  isAsync: OptionalFlag,
  agentId: OptionalText,
});

const SendMessageInput = Schema.Struct({
  to: OptionalText,
  summary: OptionalText,
  message: OptionalText,
});

const SendMessageOutput = Schema.Struct({
  success: OptionalFlag,
  message: OptionalText,
  resumedAgentId: OptionalText,
  pin: Schema.optional(Schema.Struct({ id: OptionalText })),
});

const AgentTarget = Schema.Struct({ target: OptionalText });

const SendInputInput = Schema.Struct({ target: OptionalText, message: OptionalText });

const WaitInput = Schema.Struct({ targets: Schema.Array(Schema.String) });

const AgentStates = Schema.Struct({
  timedOut: OptionalFlag,
  agents: Schema.Array(
    Schema.Struct({
      agentId: OptionalText,
      status: OptionalText,
      message: Schema.optional(Schema.NullOr(AgentReply)),
    }),
  ),
});

const waitInput: TranscriptPreviewDecoder = (input) =>
  Option.map(Schema.decodeUnknownOption(WaitInput)(input), ({ targets }) => ({
    targets: Array.take(targets, AGENT_PREVIEW_LIMIT),
    ...(targets.length > AGENT_PREVIEW_LIMIT ? { targetsTruncated: true } : {}),
  }));

const agentStates: TranscriptPreviewDecoder = (output) =>
  Option.map(Schema.decodeUnknownOption(AgentStates)(output), ({ agents, ...fields }) => ({
    ...fields,
    agents: Array.take(agents, AGENT_PREVIEW_LIMIT),
    ...(agents.length > AGENT_PREVIEW_LIMIT ? { agentsTruncated: true } : {}),
  }));

const subagentPayload = slimPayload(
  Schema.decodeUnknownOption(SubagentInput),
  Schema.decodeUnknownOption(SubagentOutput),
);

const targetPayload = slimPayload(Schema.decodeUnknownOption(AgentTarget), agentStates);

export const HARNESS_AGENT_PAYLOADS = {
  Agent: subagentPayload,
  Task: subagentPayload,
  SendMessage: slimPayload(
    Schema.decodeUnknownOption(SendMessageInput),
    Schema.decodeUnknownOption(SendMessageOutput),
  ),
  send_input: slimPayload(Schema.decodeUnknownOption(SendInputInput), agentStates),
  wait_agent: slimPayload(waitInput, agentStates),
  close_agent: targetPayload,
  resume_agent: targetPayload,
} satisfies Partial<
  Record<HarnessChainToolName, (source: TranscriptToolPayloadSource) => TranscriptToolPayload>
>;
