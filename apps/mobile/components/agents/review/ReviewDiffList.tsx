import type { FlashListRef, ViewToken } from "@shopify/flash-list";
import type { ReactNode, RefObject } from "react";
import type { LineTarget, ReviewAnnotation, ReviewRow } from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { FlashList } from "@shopify/flash-list";
import { View } from "react-native";
import { lineLabel } from "@/lib/agents/review/reviewPrompt";
import { ReviewDiffGap, ReviewDiffLine } from "./ReviewDiffLine";
import { ReviewFileHeader } from "./ReviewFileHeader";

interface ReviewDiffListProps {
  readonly rows: ReadonlyArray<ReviewRow>;
  readonly listRef: RefObject<FlashListRef<ReviewRow> | null>;
  readonly canComment: boolean;
  readonly commentCounts: ReadonlyMap<string, number>;
  readonly onToggle: (path: string) => void;
  readonly onDraft: (path: string, target: LineTarget) => void;
  readonly onVisiblePaths: (paths: ReadonlyArray<string>) => void;
  readonly renderAnnotation: (annotation: ReviewAnnotation) => ReactNode;
}

const VIEWABILITY = { itemVisiblePercentThreshold: 1, minimumViewTime: 120 };

const rowPath = (row: ReviewRow) => {
  if (row.type === "file") return row.file.path;
  if (row.type === "line") return row.path;

  return undefined;
};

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
  const renderItem = ({ item }: { readonly item: ReviewRow }) => {
    if (item.type === "file") {
      return (
        <ReviewFileHeader
          file={item.file}
          patch={item.patch}
          collapsed={item.collapsed}
          commentCount={commentCounts.get(item.file.path) ?? 0}
          onToggle={() => onToggle(item.file.path)}
        />
      );
    }

    if (item.type === "gap") return <ReviewDiffGap count={item.count} />;

    if (item.type === "annotation") {
      return <View className="px-2 py-1.5">{renderAnnotation(item.annotation)}</View>;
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
        label={canComment ? m.agents_review_comment_location({ line: label }) : undefined}
        onPress={canComment ? () => onDraft(path, target) : undefined}
      />
    );
  };

  const onViewableItemsChanged = ({ viewableItems }: { viewableItems: ViewToken<ReviewRow>[] }) =>
    onVisiblePaths([...new Set(viewableItems.flatMap(({ item }) => rowPath(item) ?? []))]);

  return (
    <FlashList
      ref={listRef}
      data={rows}
      keyExtractor={(row) => row.key}
      getItemType={(row) => row.type}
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
