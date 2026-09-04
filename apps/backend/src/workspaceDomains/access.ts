import { Effect } from "effect";
import { NotWorkspaceOwner } from "#workspaceDomains/errors";

export const requireOwner = (member: { readonly role: string }) =>
  member.role === "owner"
    ? Effect.void
    : Effect.fail(
        new NotWorkspaceOwner({
          message: "Only the workspace owner can manage its domain",
        }),
      );
