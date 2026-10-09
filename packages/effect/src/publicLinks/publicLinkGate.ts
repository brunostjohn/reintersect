import type { PublicLinkGateTarget } from "./types";

interface CanSharePubliclyOptions {
  readonly flagOn: boolean;
  readonly workspaceEnabled: boolean;
  readonly target: PublicLinkGateTarget;
}

export const canSharePublicly = ({ flagOn, workspaceEnabled, target }: CanSharePubliclyOptions) =>
  flagOn &&
  workspaceEnabled &&
  (target.kind === "agentChat"
    ? target.ownerMemberId === target.viewerMemberId
    : !(target.circle.external || target.circle.connected || target.unsupported));
