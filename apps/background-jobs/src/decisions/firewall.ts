import { DECISION_GATHER_VERSION } from "@reintersect/decisions";
import { Effect, HashSet } from "effect";
import { connectedCircleIds, hostCrossesConnection } from "#services/connectedCircles";

const FIREWALLED_DECISION_GATHER_VERSION = `${DECISION_GATHER_VERSION}:firewalled`;

export const decisionGatherVersion = (firewalled: boolean) =>
  firewalled ? FIREWALLED_DECISION_GATHER_VERSION : DECISION_GATHER_VERSION;

export const gatheredUnderFirewall = (gatherVersion: string | null) =>
  gatherVersion === FIREWALLED_DECISION_GATHER_VERSION;

interface DecisionFirewallOptions {
  readonly postId: string;
  readonly teamId: string;
}

export const decisionUnderFirewall = Effect.fn("decision.underFirewall")(function* ({
  postId,
  teamId,
}: DecisionFirewallOptions) {
  const connected = yield* connectedCircleIds([teamId]);

  if (!HashSet.has(connected, teamId)) return false;

  return yield* hostCrossesConnection({ postId, commentId: null });
});
