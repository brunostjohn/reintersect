import type { ConversationNudgeKind } from "$lib/analytics/types";
import { m } from "@reintersect/copy/messages";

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

  if (others.length === 0 && includesMe) return m.circles_nudge_commenters_you();
  if (others.length === 0) return m.circles_nudge_commenters_few();
  if (others.length > MAX_NAMED_COMMENTERS)
    return m.circles_nudge_commenters_two_and_others({ first, second });
  if (others.length === 1 && includesMe) return m.circles_nudge_commenters_one_and_you({ first });
  if (others.length === 1) return m.circles_nudge_commenters_one({ first });
  if (includesMe) return m.circles_nudge_commenters_two_and_you({ first, second });

  return m.circles_nudge_commenters_two({ first, second });
};

export const decideNudgeBody = (options: CommenterSentenceOptions) =>
  m.circles_nudge_decide_body({ commenters: commenterSentence(options) });
