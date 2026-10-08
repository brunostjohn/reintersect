import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";

export class InviteCodeInvalidError extends Schema.TaggedError<InviteCodeInvalidError>()(
  "InviteCodeInvalidError",
  { reason: Schema.Literal("not_found", "used_up", "expired", "own_workspace") },
  HttpApiSchema.annotations({ status: 400 }),
) {}

export class WorkspaceAccessRequiredError extends Schema.TaggedError<WorkspaceAccessRequiredError>()(
  "WorkspaceAccessRequiredError",
  {},
  HttpApiSchema.annotations({ status: 403 }),
) {}
