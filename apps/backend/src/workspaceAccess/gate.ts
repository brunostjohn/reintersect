import type { WorkspaceCreationGateOptions } from "./types";
import { APIError } from "better-auth";
import { Effect, Option } from "effect";
import { workspaceAccess } from "./access";

export const WORKSPACE_CREATE_PATH = "/organization/create";

export const workspaceCreationGate = Effect.fn("workspaceAccess.creationGate")(function* ({
  authSession,
  cookieHeader,
}: WorkspaceCreationGateOptions) {
  const access = yield* Effect.transposeMapOption(Option.fromNullable(authSession), ({ user }) =>
    workspaceAccess({ userId: user.id, email: user.email, cookieHeader }),
  );

  if (Option.exists(access, Option.isNone)) {
    return yield* Effect.fail(new APIError("FORBIDDEN", { message: "workspace_access_required" }));
  }
});
