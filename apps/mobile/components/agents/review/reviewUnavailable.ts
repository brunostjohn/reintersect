import type { ConversationType } from "@reintersect/database/browser";
import type { CodingReviewUnavailableReason } from "@reintersect/effect/codingReview";
import { m } from "@reintersect/copy/messages";
import { agentKindName } from "@/lib/agents/agentKind";

interface UnavailableViewOptions {
  readonly reason: CodingReviewUnavailableReason | undefined;
  readonly sandboxState: string | undefined;
  readonly conversationType: ConversationType;
  readonly canWrite: boolean;
}

export interface UnavailableView {
  readonly title: string;
  readonly body: string;
  readonly canWake: boolean;
}

export const reviewUnavailableView = ({
  reason,
  sandboxState,
  conversationType,
  canWrite,
}: UnavailableViewOptions): UnavailableView => {
  const agent = agentKindName(conversationType);

  if (reason === "sandboxNotRunning" && sandboxState === "Expired") {
    return {
      title: m.agents_review_sandbox_expired_title(),
      body: m.agents_review_sandbox_expired_body({ agent }),
      canWake: false,
    };
  }

  if (reason === "sandboxNotRunning") {
    return {
      title: m.agents_review_sandbox_asleep_title(),
      body: m.agents_review_sandbox_asleep_body(),
      canWake: canWrite,
    };
  }

  if (reason === "commitNotFound") {
    return {
      title: m.agents_review_commit_missing_title(),
      body: m.agents_review_commit_missing_body(),
      canWake: false,
    };
  }

  return {
    title: m.agents_review_no_repository_title(),
    body: m.agents_review_no_repository_body({ agent }),
    canWake: false,
  };
};
