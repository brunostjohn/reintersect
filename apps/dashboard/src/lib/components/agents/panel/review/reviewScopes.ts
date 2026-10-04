import type { CodingReviewScope } from "@reintersect/effect/codingReview";
import { m } from "@reintersect/copy/messages";

const SCOPE_LABELS: Readonly<Record<CodingReviewScope, () => string>> = {
  uncommitted: () => m.agents_review_scope_uncommitted(),
  unstaged: () => m.agents_review_scope_unstaged(),
  staged: () => m.agents_review_scope_staged(),
  commit: () => m.agents_review_scope_committed(),
  branch: () => m.agents_review_scope_branch(),
};

export const scopeLabel = (scope: CodingReviewScope) => SCOPE_LABELS[scope]();
