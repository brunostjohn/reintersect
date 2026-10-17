import type { LegendListRef } from "@legendapp/list/react-native";
import type { ConversationType } from "@reintersect/database/browser";
import type { ReactNode } from "react";
import type {
  ReviewAnnotation,
  ReviewComment,
  ReviewFile,
  ReviewTransport,
} from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { PanelErrorState } from "@/components/agents/panel/PanelStates";
import { reviewTotals } from "@/lib/agents/review/reviewFiles";
import { annotationRowKey, reviewRows } from "@/lib/agents/review/reviewRows";
import { ReviewAnnotationView } from "./ReviewAnnotationView";
import { ReviewDiffList } from "./ReviewDiffList";
import { ReviewFileTree } from "./ReviewFileTree";
import { ReviewStateView } from "./ReviewStateView";
import { ReviewStoredNotice } from "./ReviewStoredNotice";
import { ReviewToolbar } from "./ReviewToolbar";
import { useReviewComments } from "./reviewComments";
import { reviewUnavailableView } from "./reviewUnavailable";
import { useReviewDrafts } from "./useReviewDrafts";
import { useReviewSession } from "./useReviewSession";
import { useSandboxWake, useStoredSince } from "./useSandboxWake";

const PATCH_PREFETCH_FILES = 12;
const NO_COMMENTS: ReadonlyArray<ReviewComment> = [];
const NO_PATHS: ReadonlyArray<string> = [];
const HIDDEN_UNDER_TREE = { opacity: 0 };

interface ScrollTarget {
  readonly key: string;
  readonly lead: number;
}

export interface ReviewTabProps {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly canWrite: boolean;
  readonly active: boolean;
  readonly transport?: ReviewTransport;
}

const samePaths = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && left.every((path) => right.includes(path));

interface UnderTreeProps {
  readonly covered: boolean;
  readonly children: ReactNode;
}

const UnderTree = ({ covered, children }: UnderTreeProps) => (
  <View
    className="flex-1"
    pointerEvents={covered ? "none" : "auto"}
    accessibilityElementsHidden={covered}
    importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
    style={covered ? HIDDEN_UNDER_TREE : undefined}
  >
    {children}
  </View>
);

const toggled = (set: ReadonlySet<string>, key: string) => {
  const next = new Set(set);

  if (!next.delete(key)) next.add(key);

  return next;
};

export const ReviewTab = ({
  conversationId,
  conversationType,
  canWrite,
  active,
  transport,
}: ReviewTabProps) => {
  const { session, snapshot } = useReviewSession({ conversationId, active, transport });
  const { sandboxState, waking, wake } = useSandboxWake({ conversationId, session, snapshot });
  const comments = useReviewComments();
  const listRef = useRef<LegendListRef>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  const [activePath, setActivePath] = useState<string>();
  const [scrollTarget, setScrollTarget] = useState<ScrollTarget>();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [visiblePaths, setVisiblePaths] = useState(NO_PATHS);
  const { files, data, status, patchOf } = snapshot;
  const storedAt = data?.storedAt;
  const since = useStoredSince(storedAt);
  const savedComments = comments?.items ?? NO_COMMENTS;
  const canComment = canWrite && comments !== undefined;
  const focusRow = (key: string) => setScrollTarget({ key, lead: 1 });
  const drafts = useReviewDrafts({
    conversationId,
    conversationType,
    snapshot,
    onOpened: (draft) => focusRow(annotationRowKey(draft.path, draft.key)),
  });
  const shownDrafts = drafts.drafts;
  const rows = useMemo(
    () => reviewRows({ files, patchOf, collapsed, drafts: shownDrafts, comments: savedComments }),
    [files, patchOf, collapsed, shownDrafts, savedComments],
  );
  const latest = useRef({ save: drafts.save, close: drafts.close, focusRow });
  const commentCounts = useMemo(
    () =>
      savedComments.reduce(
        (counts, comment) => counts.set(comment.path, (counts.get(comment.path) ?? 0) + 1),
        new Map<string, number>(),
      ),
    [savedComments],
  );
  const browsingTree = treeOpen && status === "ready" && files.length > 0;
  const showToolbar =
    status !== "unavailable" ||
    snapshot.reason === "commitNotFound" ||
    (storedAt !== undefined && sandboxState !== "Expired");

  useEffect(() => {
    const order = new Map(files.map((file, index) => [file.path, index]));
    const indices = visiblePaths.flatMap((path) => order.get(path) ?? []);
    const first = indices.length === 0 ? 0 : Math.min(...indices);
    const last = indices.length === 0 ? -1 : Math.max(...indices);

    session.patches.want(files.slice(first, last + 1 + PATCH_PREFETCH_FILES));
  }, [files, visiblePaths, session]);

  useEffect(() => {
    if (scrollTarget === undefined) return;

    const index = rows.findIndex((row) => row.key === scrollTarget.key);

    if (index < 0) return;

    setScrollTarget(undefined);
    void listRef.current?.scrollToIndex({
      index: Math.max(0, index - scrollTarget.lead),
      animated: true,
      viewPosition: 0,
    });
  }, [rows, scrollTarget]);

  const scrollToFile = (path: string) => {
    setCollapsed((current) => new Set([...current].filter((key) => key !== path)));
    setActivePath(path);
    setScrollTarget({ key: `file:${path}`, lead: 0 });
  };

  const revealRequest = comments?.revealRequest;
  const consumeReveal = comments?.consumeReveal;

  useEffect(() => {
    if (revealRequest === undefined || !active) return;

    const { path, id } = revealRequest.comment;

    consumeReveal?.(revealRequest.nonce);
    setTreeOpen(false);
    setCollapsed((current) => new Set([...current].filter((key) => key !== path)));
    setActivePath(path);
    setScrollTarget({ key: annotationRowKey(path, id), lead: 1 });
  }, [revealRequest, active, consumeReveal]);

  useLayoutEffect(() => {
    latest.current = { save: drafts.save, close: drafts.close, focusRow };
  });

  const { editor } = drafts;
  const renderAnnotation = useCallback(
    (annotation: ReviewAnnotation) => {
      const path = annotation.kind === "draft" ? annotation.draft.path : annotation.comment.path;

      return (
        <ReviewAnnotationView
          key={annotation.key}
          annotation={annotation}
          editor={editor}
          onSave={(draft, body) => latest.current.save(draft, body)}
          onClose={(key) => latest.current.close(key)}
          onFocus={() => latest.current.focusRow(annotationRowKey(path, annotation.key))}
        />
      );
    },
    [editor],
  );
  const showVisiblePaths = useCallback(
    (next: ReadonlyArray<string>) =>
      setVisiblePaths((current) => (samePaths(current, next) ? current : next)),
    [],
  );
  const toggleFile = useCallback(
    (path: string) => setCollapsed((current) => toggled(current, path)),
    [],
  );

  const selectFile = (file: ReviewFile) => {
    setTreeOpen(false);
    scrollToFile(file.path);
  };

  const content = () => {
    if (status === "failed") {
      return <PanelErrorState message={m.agents_review_load_failed()} onRetry={session.refresh} />;
    }

    if (status === "unavailable") {
      const view = reviewUnavailableView({
        reason: snapshot.reason,
        sandboxState,
        conversationType,
        canWrite,
      });

      return (
        <ReviewStateView
          testID="reviewUnavailable"
          title={view.title}
          body={view.body}
          action={
            view.canWake ? { label: m.agents_review_sandbox_wake(), onPress: wake } : undefined
          }
          pending={waking}
        />
      );
    }

    if (status !== "ready") return <ReviewStateView title={m.agents_review_loading()} working />;

    if (files.length === 0) {
      return (
        <ReviewStateView
          title={m.agents_review_empty_title()}
          body={m.agents_review_empty_body()}
        />
      );
    }

    return (
      <ReviewDiffList
        rows={rows}
        listRef={listRef}
        canComment={canComment}
        commentCounts={commentCounts}
        onToggle={toggleFile}
        onDraft={drafts.open}
        onVisiblePaths={showVisiblePaths}
        renderAnnotation={renderAnnotation}
      />
    );
  };

  return (
    <View testID="reviewTab" className="flex-1">
      {showToolbar ? (
        <ReviewToolbar
          selection={snapshot.selection}
          data={data}
          totals={data === undefined ? undefined : reviewTotals(files)}
          refreshing={snapshot.refreshing || status === "loading"}
          treeOpen={treeOpen}
          onSelect={session.select}
          onRefresh={session.refresh}
          onToggleTree={() => setTreeOpen((open) => !open)}
        />
      ) : null}
      {status === "ready" && since !== undefined ? (
        <ReviewStoredNotice since={since} canWake={canWrite} waking={waking} onWake={wake} />
      ) : null}
      {status === "ready" && data?.truncated ? (
        <Text
          lineBreakStrategyIOS="push-out"
          className="border-border/70 border-b bg-foreground/[0.04] px-4 py-2 text-caption1 text-muted-foreground"
        >
          {m.agents_review_truncated()}
        </Text>
      ) : null}
      <View className="flex-1">
        <UnderTree covered={browsingTree}>{content()}</UnderTree>
        {browsingTree ? (
          <View className="absolute inset-0">
            <ReviewFileTree
              files={files}
              activePath={activePath}
              commentCounts={commentCounts}
              onSelect={selectFile}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
};
