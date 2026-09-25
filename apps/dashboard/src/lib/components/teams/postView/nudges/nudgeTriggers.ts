import type { ConversationNudgeKind } from "$lib/analytics/types";

export interface NudgeSignals {
  readonly decisionsEnabled: boolean;
  readonly decided: boolean;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly hasLatestRun: boolean;
  readonly commentCount: number;
  readonly topCommenterCount: number;
  readonly executeEnabled: boolean;
  readonly hasExecutionOnPost: boolean;
  readonly activationReady: boolean;
  readonly hasResolvedEver: boolean;
  readonly hasExecutedEver: boolean;
  readonly memberAgeMs: number;
  readonly workspaceHasDecision: boolean;
  readonly workspaceHasExecution: boolean;
  readonly dismissedDecide: boolean;
  readonly dismissedExecute: boolean;
  readonly unpromotedApp: boolean;
}

export const MIN_DISCUSSION_REPLIES = 2;
export const MIN_DISCUSSION_COMMENTERS = 2;
export const SEASONED_MEMBER_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const isSettledWorkspace = (signals: NudgeSignals) =>
  signals.memberAgeMs > SEASONED_MEMBER_AGE_MS &&
  (signals.workspaceHasDecision || signals.workspaceHasExecution);

export const resolveNudge = (signals: NudgeSignals): ConversationNudgeKind | null => {
  if (signals.unpromotedApp) return null;
  if (!signals.activationReady || isSettledWorkspace(signals)) return null;

  if (
    signals.decided &&
    signals.executeEnabled &&
    !signals.hasExecutionOnPost &&
    !signals.hasExecutedEver &&
    !signals.dismissedExecute
  ) {
    return "execute";
  }

  if (
    signals.decisionsEnabled &&
    !signals.decided &&
    !signals.pending &&
    !signals.failed &&
    !signals.hasLatestRun &&
    signals.commentCount >= MIN_DISCUSSION_REPLIES &&
    signals.topCommenterCount >= MIN_DISCUSSION_COMMENTERS &&
    !signals.hasResolvedEver &&
    !signals.dismissedDecide
  ) {
    return "decide";
  }

  return null;
};

export interface CommenterSentenceOptions {
  readonly names: readonly string[];
  readonly includesMe: boolean;
}

const MAX_NAMED_COMMENTERS = 2;

export const commenterSentence = ({ names, includesMe }: CommenterSentenceOptions): string => {
  const others = names.map((name) => name.trim()).filter((name) => name.length > 0);
  const [first, second] = others;

  if (others.length === 0 && includesMe) return "You've replied.";
  if (others.length === 0) return "A few people have replied.";
  if (others.length > MAX_NAMED_COMMENTERS) return `${first}, ${second} and others have replied.`;
  if (others.length === 1 && includesMe) return `${first} and you have replied.`;
  if (others.length === 1) return `${first} has replied.`;
  if (includesMe) return `${first}, ${second} and you have replied.`;

  return `${first} and ${second} have replied.`;
};

export const decideNudgeBody = (options: CommenterSentenceOptions) =>
  `${commenterSentence(options)} Resolve this conversation to record the decision and its reasoning.`;
