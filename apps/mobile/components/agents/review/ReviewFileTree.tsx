import type { CodingReviewFileStatus } from "@reintersect/effect/codingReview";
import type { ReviewFile, ReviewTreeRow } from "@/lib/agents/review/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight, MessageSquareText, Search } from "lucide-react-native";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { filterReviewFiles, flattenReviewTree, reviewTree } from "@/lib/agents/review/reviewFiles";
import { reviewFileIcon } from "./ReviewFileHeader";

const STATUS_CLASS: Readonly<Record<CodingReviewFileStatus, string>> = {
  added: "border-emerald-600/70 text-emerald-600 dark:border-emerald-400/70 dark:text-emerald-400",
  deleted: "border-red-600/70 text-red-600 dark:border-red-400/70 dark:text-red-400",
  modified: "border-amber-600/70 text-amber-600 dark:border-amber-400/70 dark:text-amber-400",
  renamed: "border-sky-600/70 text-sky-600 dark:border-sky-400/70 dark:text-sky-400",
};

const STATUS_GLYPH: Readonly<Record<CodingReviewFileStatus, string>> = {
  added: "+",
  deleted: "−",
  modified: "•",
  renamed: "→",
};

const STATUS_LABEL: Readonly<Record<CodingReviewFileStatus, () => string>> = {
  added: () => m.agents_review_status_added(),
  deleted: () => m.agents_review_status_deleted(),
  modified: () => m.agents_review_status_modified(),
  renamed: () => m.agents_review_status_renamed(),
};

const INDENT_PX = 14;
const TREE_ROW_ESTIMATE = 44;

interface ReviewFileTreeProps {
  readonly files: ReadonlyArray<ReviewFile>;
  readonly activePath: string | undefined;
  readonly commentCounts: ReadonlyMap<string, number>;
  readonly onSelect: (file: ReviewFile) => void;
}

interface TreeRowProps {
  readonly row: ReviewTreeRow;
  readonly open: boolean;
  readonly active: boolean;
  readonly comments: number;
  readonly onPress: () => void;
}

const TreeRow = ({ row, open, active, comments, onPress }: TreeRowProps) => {
  const { node } = row;

  if (node.kind === "directory") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        style={{ paddingLeft: row.depth * INDENT_PX + 8 }}
        className="min-h-11 flex-row items-center gap-1.5 rounded-xl pr-3 active:bg-foreground/[0.06]"
      >
        <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
          <Icon icon={ChevronRight} size={14} tone="secondary" />
        </View>
        <Text className="min-w-0 flex-1 text-subhead text-foreground">{node.name}</Text>
      </Pressable>
    );
  }

  const { file } = node;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${file.path}, ${STATUS_LABEL[file.status]()}`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{ paddingLeft: row.depth * INDENT_PX + 28 }}
      className={cn(
        "min-h-11 flex-row items-center gap-2 rounded-xl pr-3 active:bg-foreground/[0.06]",
        active && "bg-foreground/[0.06]",
      )}
    >
      <Icon icon={reviewFileIcon(file.path)} size={15} tone="secondary" />
      <Text
        className={cn(
          "min-w-0 flex-1 text-subhead",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {node.name}
      </Text>
      {comments > 0 ? (
        <View
          accessible
          accessibilityLabel={m.agents_review_tree_comment_count({ count: comments })}
          className="flex-row items-center gap-0.5"
        >
          <Icon icon={MessageSquareText} size={12} tone="secondary" />
          <Text className="text-caption1 text-muted-foreground">{comments}</Text>
        </View>
      ) : null}
      <View
        className={cn(
          "size-[18px] items-center justify-center rounded-[5px] border",
          STATUS_CLASS[file.status],
        )}
      >
        <Text className={cn("font-semibold text-[11px] leading-[13px]", STATUS_CLASS[file.status])}>
          {STATUS_GLYPH[file.status]}
        </Text>
      </View>
    </Pressable>
  );
};

export const ReviewFileTree = ({
  files,
  activePath,
  commentCounts,
  onSelect,
}: ReviewFileTreeProps) => {
  const theme = useTheme();
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo(
    () => flattenReviewTree(reviewTree(filterReviewFiles(files, query)), closed),
    [files, query, closed],
  );
  const latestSelect = useRef(onSelect);
  const rowContext = useMemo(
    () => ({ closed, activePath, commentCounts }),
    [closed, activePath, commentCounts],
  );

  useLayoutEffect(() => {
    latestSelect.current = onSelect;
  });

  const toggle = (key: string) =>
    setClosed((current) => {
      const next = new Set(current);

      if (!next.delete(key)) next.add(key);

      return next;
    });

  return (
    <View testID="reviewFileTree" className="flex-1">
      <View className="px-3 pt-2 pb-1">
        <View className="h-10 flex-row items-center gap-2 rounded-xl bg-foreground/[0.06] px-3">
          <Icon icon={Search} size={15} tone="secondary" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            accessibilityLabel={m.agents_review_filter_label()}
            placeholder={m.agents_review_filter_placeholder()}
            placeholderTextColor={theme.mutedForeground}
            selectionColor={theme.foreground}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            className="h-10 min-w-0 flex-1 py-0 font-sans text-[16px] text-foreground"
          />
        </View>
      </View>
      {rows.length === 0 ? (
        <Text className="px-5 py-3 text-subhead text-muted-foreground">
          {m.agents_review_filter_empty()}
        </Text>
      ) : (
        <LegendList
          data={rows}
          extraData={rowContext}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.node.kind}
          estimatedItemSize={TREE_ROW_ESTIMATE}
          recycleItems
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          accessibilityLabel={m.agents_review_tree_label()}
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 32 }}
          renderItem={({ item }) => (
            <TreeRow
              row={item}
              open={!closed.has(item.node.key)}
              active={item.node.kind === "file" && item.node.file.path === activePath}
              comments={
                item.node.kind === "file" ? (commentCounts.get(item.node.file.path) ?? 0) : 0
              }
              onPress={() =>
                item.node.kind === "file"
                  ? latestSelect.current(item.node.file)
                  : toggle(item.node.key)
              }
            />
          )}
        />
      )}
    </View>
  );
};
