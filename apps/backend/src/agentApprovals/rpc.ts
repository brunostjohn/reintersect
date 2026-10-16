import { Rpc, RpcGroup } from "@effect/rpc";
import { Schema } from "effect";
import { DbError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  AgentToolApprovalNotApproverError,
  AgentToolApprovalNotFoundError,
  AgentToolInputInvalidError,
  AgentToolInputNotFoundError,
  AgentToolInputNotRequesterError,
  AgentToolInputUnavailableError,
} from "./errors";

export * from "./errors";

export const AgentToolApprovalPayload = Schema.Struct({
  approvalId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
});

export const AgentToolApprovalDecidedStatus = Schema.Literal("Approved", "Denied", "Expired");

export const AgentToolApprovalOutcome = Schema.Struct({
  approvalId: Schema.String,
  status: AgentToolApprovalDecidedStatus,
});

const INPUT_KEY = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const AgentToolInputAnswerValue = Schema.Union(
  Schema.String.pipe(Schema.maxLength(4000)),
  Schema.Number,
  Schema.Boolean,
);

export const AgentToolInputAnswerPayload = Schema.Struct({
  requestId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
  action: Schema.Literal("accept", "decline"),
  answers: Schema.optional(
    Schema.Record({
      key: INPUT_KEY,
      value: Schema.Record({ key: INPUT_KEY, value: AgentToolInputAnswerValue }),
    }),
  ),
});

export const AgentToolInputStatus = Schema.Literal("Answered", "Declined", "Expired");

export const AgentToolInputOutcome = Schema.Struct({
  requestId: Schema.String,
  status: AgentToolInputStatus,
});

const ANSWER_ERRORS = Schema.Union(
  AgentToolInputNotFoundError,
  AgentToolInputNotRequesterError,
  AgentToolInputInvalidError,
  AgentToolInputUnavailableError,
);

const DECIDE_ERRORS = Schema.Union(
  AgentToolApprovalNotFoundError,
  AgentToolApprovalNotApproverError,
  DbError,
);

export class AgentApprovalsRPC extends RpcGroup.make(
  Rpc.make("ApproveAgentToolCall", {
    payload: AgentToolApprovalPayload,
    success: AgentToolApprovalOutcome,
    error: DECIDE_ERRORS,
  }),
  Rpc.make("DenyAgentToolCall", {
    payload: AgentToolApprovalPayload,
    success: AgentToolApprovalOutcome,
    error: DECIDE_ERRORS,
  }),
  Rpc.make("AnswerAgentToolInput", {
    payload: AgentToolInputAnswerPayload,
    success: AgentToolInputOutcome,
    error: ANSWER_ERRORS,
  }),
).middleware(OrgRpcMiddleware) {}
