import type { EmailWorkspace } from "#types";

export const guestCallTitle = (callTitle: string | undefined, workspace: EmailWorkspace) =>
  callTitle ?? `Call with ${workspace.name}`;
