import type { ConversationType } from "@reintersect/database/browser";
import type { ReviewSnapshot } from "@/lib/agents/review/reviewSession";
import type { LineTarget, ReviewDraft } from "@/lib/agents/review/types";
import { createId } from "@paralleldrive/cuid2";
import { useMemo, useState } from "react";
import { rangeExcerpt } from "@/lib/agents/review/reviewPatch";
import { captureMobileEvent } from "@/lib/analytics";
import { useReviewComments } from "./reviewComments";
import { ReviewDraftEditor } from "./reviewDraftEditor";

interface ReviewDraftsOptions {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly snapshot: ReviewSnapshot;
  readonly onOpened: (draft: ReviewDraft) => void;
}

const NO_DRAFTS: ReadonlyArray<ReviewDraft> = [];

export const useReviewDrafts = ({
  conversationId,
  conversationType,
  snapshot,
  onOpened,
}: ReviewDraftsOptions) => {
  const comments = useReviewComments();
  const [drafts, setDrafts] = useState(NO_DRAFTS);
  const [editor] = useState(() => new ReviewDraftEditor());
  const { files, patchOf, data, selection } = snapshot;
  const shown = useMemo(() => {
    const paths = new Set(files.map(({ path }) => path));

    return drafts.filter((draft) => paths.has(draft.path));
  }, [drafts, files]);

  const open = (path: string, { side, lineNumber }: LineTarget) => {
    const existing = drafts.find(
      (candidate) =>
        candidate.path === path && candidate.side === side && candidate.endLine === lineNumber,
    );
    const draft = existing ?? {
      key: createId(),
      path,
      side,
      startLine: lineNumber,
      endLine: lineNumber,
    };

    editor.open(draft.key, "");
    if (existing === undefined) setDrafts((current) => [...current, draft]);
    onOpened(draft);
  };

  const close = (key: string) => {
    editor.drop(key);
    setDrafts((current) => current.filter((draft) => draft.key !== key));
  };

  const save = (draft: ReviewDraft, body: string) => {
    const file = files.find((candidate) => candidate.path === draft.path);
    const patch = file === undefined ? undefined : patchOf(file);
    const saved = comments?.add({
      path: draft.path,
      side: draft.side,
      startLine: draft.startLine,
      endLine: draft.endLine,
      excerpt: patch?.kind === "ready" ? rangeExcerpt(patch.patch, draft) : [],
      body,
    });

    if (saved === undefined) return;

    close(draft.key);
    captureMobileEvent("agent_review_comment_added", {
      conversation_id: conversationId,
      agent_kind: conversationType,
      review_scope: selection.scope,
      line_side: draft.side,
      line_count: draft.endLine - draft.startLine + 1,
      sandbox_asleep: data?.storedAt !== undefined,
    });
  };

  return {
    drafts: shown,
    editor,
    open,
    close,
    save,
  };
};
