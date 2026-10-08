import type { CodingReviewReady, CodingReviewScope } from "@reintersect/effect/codingReview";
import type { ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import type { ReviewSelection, ReviewTotals } from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ArrowRight, ChevronDown, ListTree, RefreshCw } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { scopeLabel } from "@/lib/agents/review/reviewScopes";
import { ReviewLineCounts } from "./ReviewLineCounts";

interface ReviewToolbarProps {
  readonly selection: ReviewSelection;
  readonly data: CodingReviewReady | undefined;
  readonly totals: ReviewTotals | undefined;
  readonly refreshing: boolean;
  readonly treeOpen: boolean;
  readonly onSelect: (selection: ReviewSelection) => void;
  readonly onRefresh: () => void;
  readonly onToggleTree: () => void;
}

const WORKING_SCOPES: ReadonlyArray<CodingReviewScope> = ["uncommitted", "unstaged", "staged"];

const scopeItems = ({
  selection,
  data,
  onSelect,
}: Pick<ReviewToolbarProps, "selection" | "data" | "onSelect">): ReadonlyArray<NativeMenuItem> => {
  const choose = (scope: CodingReviewScope, commit?: string) => () =>
    onSelect({ scope, commit, repositoryId: selection.repositoryId });
  const radio = (scope: CodingReviewScope): NativeMenuItem => ({
    label: scopeLabel(scope),
    checked: selection.scope === scope,
    onPress: choose(scope),
  });
  const commits = data?.commits ?? [];
  const commitItems: ReadonlyArray<NativeMenuItem> =
    commits.length === 0
      ? [{ label: m.agents_review_no_commits(), disabled: true }]
      : commits.map((commit) => ({
          label: commit.subject,
          subtitle: commit.shortSha,
          checked: selection.scope === "commit" && selection.commit === commit.sha,
          onPress: choose("commit", commit.sha),
        }));

  return [
    { label: "", inline: true, submenu: WORKING_SCOPES.map(radio) },
    {
      label: "",
      inline: true,
      submenu: [{ label: scopeLabel("commit"), submenu: commitItems }, radio("branch")],
    },
  ];
};

const triggerLabel = ({ selection, data }: Pick<ReviewToolbarProps, "selection" | "data">) =>
  selection.scope === "commit"
    ? (data?.commits.find(({ sha }) => sha === selection.commit)?.shortSha ??
      selection.commit?.slice(0, 7) ??
      scopeLabel("commit"))
    : scopeLabel(selection.scope);

interface ToolbarButtonProps {
  readonly label: string;
  readonly pressed?: boolean;
  readonly onPress: () => void;
  readonly children: ReactNode;
}

const ToolbarButton = ({ label, pressed, onPress, children }: ToolbarButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={pressed === undefined ? undefined : { selected: pressed }}
    hitSlop={4}
    onPress={onPress}
    className={cn(
      "size-9 items-center justify-center rounded-full active:bg-foreground/[0.06]",
      pressed && "bg-foreground/[0.06]",
    )}
  >
    {children}
  </Pressable>
);

const ReviewRevision = ({ data }: { readonly data: CodingReviewReady }) => {
  const commit =
    data.scope === "commit" ? data.commits.find(({ sha }) => sha === data.commit) : undefined;
  const repository =
    data.repositories.length > 1
      ? data.repositories.find(({ repositoryId }) => repositoryId === data.repositoryId)
      : undefined;

  return (
    <View className="mt-1 flex-row flex-wrap items-center gap-x-1.5 px-1">
      {repository ? (
        <Text className="font-medium text-caption1 text-foreground/80">{repository.fullName}</Text>
      ) : null}
      {commit ? (
        <Text className="text-caption1 text-muted-foreground">
          <Text className="font-[Menlo] text-caption1 text-muted-foreground">
            {commit.shortSha}
          </Text>{" "}
          {commit.subject}
        </Text>
      ) : (
        <>
          <Text className="font-[Menlo] text-caption1 text-muted-foreground">{data.head}</Text>
          {data.scope === "branch" ? (
            <>
              <Icon icon={ArrowRight} size={12} tone="secondary" />
              <Text className="font-[Menlo] text-caption1 text-muted-foreground">{data.base}</Text>
            </>
          ) : null}
        </>
      )}
    </View>
  );
};

export const ReviewToolbar = (props: ReviewToolbarProps) => {
  const { data, totals, refreshing, treeOpen, onRefresh, onToggleTree } = props;
  const label = triggerLabel(props);

  return (
    <View className="border-border/70 border-b px-3 pt-1 pb-2" testID="reviewToolbar">
      <View className="flex-row items-center gap-2">
        <NativeDropdown items={scopeItems(props)} label={m.agents_review_scope_menu_label()}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.agents_review_scope_menu({ scope: label })}
            className="h-9 flex-row items-center gap-1 rounded-full bg-foreground/[0.06] px-3.5 active:opacity-70"
          >
            <Text numberOfLines={1} className="max-w-40 font-medium text-subhead">
              {label}
            </Text>
            <Icon icon={ChevronDown} size={14} tone="secondary" />
          </Pressable>
        </NativeDropdown>
        {totals ? (
          <ReviewLineCounts additions={totals.additions} deletions={totals.deletions} />
        ) : null}
        <View className="flex-1" />
        <ToolbarButton label={m.common_actions_refresh()} onPress={onRefresh}>
          {refreshing ? (
            <ActivityIndicator size="small" />
          ) : (
            <Icon icon={RefreshCw} size={17} tone="secondary" />
          )}
        </ToolbarButton>
        <ToolbarButton
          label={m.agents_review_toggle_tree()}
          pressed={treeOpen}
          onPress={onToggleTree}
        >
          <Icon icon={ListTree} size={18} tone={treeOpen ? "label" : "secondary"} />
        </ToolbarButton>
      </View>
      {data ? <ReviewRevision data={data} /> : null}
    </View>
  );
};
