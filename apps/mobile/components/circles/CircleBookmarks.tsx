import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import { m } from "@reintersect/copy/messages";
import { CircleAlert } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { BookmarkRows } from "@/components/circles/BookmarkRows";
import { useCircleBookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import { EmptyState } from "@/components/EmptyState";

export interface CircleBookmarksProps {
  teamId: string;
  slug: string;
  onEdit: (mode: BookmarkEditorMode) => void;
}

const CircleBookmarksContent = ({
  teamId,
  slug,
  onEdit,
  onRetry,
}: CircleBookmarksProps & { onRetry: () => void }) => {
  const actions = useCircleBookmarkActions({ slug, teamId });

  if (actions.details.type === "error") {
    return (
      <EmptyState
        size="compact"
        icon={CircleAlert}
        message={m.mobile_circle_bookmarks_load_failed()}
        action={{ label: m.common_actions_try_again(), onPress: onRetry }}
      />
    );
  }
  if (actions.rows.length === 0) return null;

  return (
    <View testID="circleBookmarks" className="pt-1 pb-2">
      <BookmarkRows actions={actions} onEdit={onEdit} />
    </View>
  );
};

export const CircleBookmarks = (props: CircleBookmarksProps) => {
  const [retry, setRetry] = useState(0);

  return (
    <CircleBookmarksContent
      key={`${props.teamId}:${retry}`}
      {...props}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
};
