import type {
  LegendListRef,
  LegendListRenderItemProps,
  ViewToken,
} from "@legendapp/list/react-native";
import type { ReactNode, RefObject } from "react";
import type { LineTarget, ReviewAnnotation, ReviewRow } from "@/lib/agents/review/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { lineLabel } from "@/lib/agents/review/reviewPrompt";
import { ReviewDiffGap, ReviewDiffLine } from "./ReviewDiffLine";
import { ReviewFileHeader } from "./ReviewFileHeader";

interface ReviewDiffListProps {
  readonly rows: ReadonlyArray<ReviewRow>;
  readonly listRef: RefObject<LegendListRef | null>;
  readonly canComment: boolean;
  readonly commentCounts: ReadonlyMap<string, number>;
  readonly onToggle: (path: string) => void;
  readonly onDraft: (path: string, target: LineTarget) => void;
  readonly onVisiblePaths: (paths: ReadonlyArray<string>) => void;
  readonly renderAnnotation: (annotation: ReviewAnnotation) => ReactNode;
}

const VIEWABILITY = { itemVisiblePercentThreshold: 1, minimumViewTime: 120 };
const LINE_ESTIMATE = 20;
const FILE_HEADER_ESTIMATE = 48;
const GAP_HEIGHT = 32;

const rowPath = (row: ReviewRow) => {
  if (row.type === "file") return row.file.path;
  if (row.type === "line") return row.path;

  return undefined;
};

const rowType = (row: ReviewRow) => row.type;

const rowKey = (row: ReviewRow) => row.key;

const fixedRowSize = (row: ReviewRow) => (row.type === "gap" ? GAP_HEIGHT : undefined);

const rowEstimate = (row: ReviewRow) => (row.type === "file" ? FILE_HEADER_ESTIMATE : undefined);

interface ReviewRowContext {
  readonly canComment: boolean;
  readonly commentCounts: ReadonlyMap<string, number>;
  readonly renderAnnotation: (annotation: ReviewAnnotation) => ReactNode;
}

export const ReviewDiffList = ({
  rows,
  listRef,
  canComment,
  commentCounts,
  onToggle,
  onDraft,
  onVisiblePaths,
  renderAnnotation,
}: ReviewDiffListProps) => {
  const latest = useRef({ onToggle, onDraft, onVisiblePaths });
  const rowContext = useMemo(
    (): ReviewRowContext => ({ canComment, commentCounts, renderAnnotation }),
    [canComment, commentCounts, renderAnnotation],
  );

  useLayoutEffect(() => {
    latest.current = { onToggle, onDraft, onVisiblePaths };
  });

  const renderItem = useCallback(
    ({ item, extraData }: LegendListRenderItemProps<ReviewRow, string | undefined>) => {
      const context: ReviewRowContext = extraData;

      if (item.type === "file") {
        return (
          <ReviewFileHeader
            file={item.file}
            patch={item.patch}
            collapsed={item.collapsed}
            commentCount={context.commentCounts.get(item.file.path) ?? 0}
            onToggle={() => latest.current.onToggle(item.file.path)}
          />
        );
      }

      if (item.type === "gap") return <ReviewDiffGap count={item.count} />;

      if (item.type === "annotation") {
        return <View className="px-2 py-1.5">{context.renderAnnotation(item.annotation)}</View>;
      }

      const { path, target } = item;
      const label = lineLabel({
        side: target.side,
        startLine: target.lineNumber,
        endLine: target.lineNumber,
      });

      return (
        <ReviewDiffLine
          line={item.line}
          label={context.canComment ? m.agents_review_comment_location({ line: label }) : undefined}
          onPress={context.canComment ? () => latest.current.onDraft(path, target) : undefined}
        />
      );
    },
    [],
  );

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ReviewRow>[] }) =>
      latest.current.onVisiblePaths([
        ...new Set(viewableItems.flatMap(({ item }) => rowPath(item) ?? [])),
      ]),
    [],
  );

  return (
    <LegendList
      ref={listRef}
      data={rows}
      extraData={rowContext}
      keyExtractor={rowKey}
      getItemType={rowType}
      getFixedItemSize={fixedRowSize}
      getEstimatedItemSize={rowEstimate}
      estimatedItemSize={LINE_ESTIMATE}
      recycleItems
      renderItem={renderItem}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={VIEWABILITY}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingBottom: 48 }}
      testID="reviewDiffList"
    />
  );
};
