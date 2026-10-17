import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import { m } from "@reintersect/copy/messages";
import { TEAM_BOOKMARK_LIMIT } from "@reintersect/effect/schema";
import { cn, Text } from "@reintersect/ui-react-native";
import { Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { bookmarkLinkCount } from "@/components/circleChat/circleBookmarkItems";
import { useCircleBookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import { Icon } from "@/components/native/Icon";
import { captureMobileEvent } from "@/lib/analytics";
import { useAboutBookmarkTree } from "./AboutBookmarkTree";

export interface AboutBookmarksOptions {
  readonly teamId: string;
  readonly slug: string;
  readonly onEdit: (mode: BookmarkEditorMode) => void;
}

export const useAboutBookmarks = ({ teamId, slug, onEdit }: AboutBookmarksOptions) => {
  const actions = useCircleBookmarkActions({ slug, teamId });
  const tree = useAboutBookmarkTree({ actions, onEdit });

  const open = (row: BookmarkRow) => {
    captureMobileEvent("circle_bookmark_opened", {
      target_circle_id: teamId,
      bookmark_id: row.id,
      bookmark_surface: "about",
    });
    actions.openLink(row);
  };

  return {
    actions,
    tree,
    open,
    count: bookmarkLinkCount(actions.rows),
    settled: actions.rows.length > 0 || actions.details.type !== "unknown",
  };
};

export const AboutBookmarksEmpty = () => (
  <Text className="text-[13px] text-muted-foreground leading-5">
    {m.circle_about_bookmarks_empty()}
  </Text>
);

export interface AboutBookmarkAddProps {
  atLimit: boolean;
  empty: boolean;
  onPress: () => void;
}

export const AboutBookmarkAdd = ({ atLimit, empty, onPress }: AboutBookmarkAddProps) => (
  <View className={cn(empty && "mt-1")}>
    <Pressable
      accessibilityRole="button"
      accessibilityHint={
        atLimit ? m.circles_bookmarks_limit_hint({ limit: TEAM_BOOKMARK_LIMIT }) : undefined
      }
      disabled={atLimit}
      onPress={onPress}
      className={cn(
        "min-h-9 flex-row items-center gap-2.5 rounded-md px-1 py-1 active:bg-muted/50",
        atLimit && "opacity-50",
      )}
      testID="circleAboutAddBookmark"
    >
      <View className="size-6 shrink-0 items-center justify-center">
        <Icon icon={Plus} size={14} tone="secondary" />
      </View>
      <Text className="text-muted-foreground text-sm">{m.circles_bookmarks_add()}</Text>
    </Pressable>
  </View>
);
