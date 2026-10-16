import { Schema } from "effect";

export class AgentToolApprovalNotFoundError extends Schema.TaggedError<AgentToolApprovalNotFoundError>()(
  "AgentToolApprovalNotFoundError",
  { approvalId: Schema.String },
) {}

export class AgentToolApprovalNotApproverError extends Schema.TaggedError<AgentToolApprovalNotApproverError>()(
  "AgentToolApprovalNotApproverError",
  { approvalId: Schema.String },
) {}

export class AgentToolInputNotFoundError extends Schema.TaggedError<AgentToolInputNotFoundError>()(
  "AgentToolInputNotFoundError",
  { requestId: Schema.String },
) {}

export class AgentToolInputNotRequesterError extends Schema.TaggedError<AgentToolInputNotRequesterError>()(
  "AgentToolInputNotRequesterError",
  { requestId: Schema.String },
) {}

export const AgentToolInputProblem = Schema.Literal(
  "missing",
  "unexpected",
  "type",
  "range",
  "choice",
  "sensitive",
);

export class AgentToolInputInvalidError extends Schema.TaggedError<AgentToolInputInvalidError>()(
  "AgentToolInputInvalidError",
  {
    requestId: Schema.String,
    issues: Schema.Array(
      Schema.Struct({ key: Schema.String, field: Schema.String, problem: AgentToolInputProblem }),
    ),
  },
) {}

export class AgentToolInputUnavailableError extends Schema.TaggedError<AgentToolInputUnavailableError>()(
  "AgentToolInputUnavailableError",
  { requestId: Schema.String },
) {}
