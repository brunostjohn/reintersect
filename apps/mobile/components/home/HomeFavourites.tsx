import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable } from "react-native";
import { FavouriteReorderList } from "@/components/home/FavouriteReorderList";
import {
  FavouriteLeading,
  favouriteTitle,
  HomeFavouriteRow,
  isRenderableFavourite,
} from "@/components/home/HomeFavouriteRow";
import { ListError } from "@/components/ListError";
import { ListSection } from "@/components/native/ListSection";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { haptics } from "@/lib/haptics";

interface EditToggleProps {
  readonly editing: boolean;
  readonly onPress: () => void;
}

const EditToggle = ({ editing, onPress }: EditToggleProps) => (
  <Pressable
    testID="homeFavouritesEdit"
    accessibilityRole="button"
    onPress={onPress}
    hitSlop={8}
    className="min-h-11 justify-center px-1 active:opacity-50"
  >
    <Text className="font-medium text-muted-foreground text-subhead">
      {editing ? m.common_actions_done() : m.common_actions_edit()}
    </Text>
  </Pressable>
);

export const HomeFavourites = ({ onRetry }: { onRetry: () => void }) => {
  const actions = useFavouriteActions();
  const { circleCounts } = useUnreadCounts();
  const { rows, details, move, reorder } = actions;
  const favourites = rows.filter(isRenderableFavourite);
  const [editing, setEditing] = useState(false);

  if (details?.type === "error") {
    return (
      <ListError
        message={m.mobile_home_favourites_load_failed()}
        action={{ label: m.common_actions_retry(), onPress: onRetry }}
      />
    );
  }
  if (favourites.length === 0) return null;

  const reorderable = favourites.length > 1;
  const editingNow = editing && reorderable;

  return (
    <ListSection
      testID="homeFavourites"
      title={m.sidebar_favourites_heading()}
      collapsible
      trailing={
        reorderable ? (
          <EditToggle
            editing={editingNow}
            onPress={() => {
              haptics.select();
              setEditing((current) => !current);
            }}
          />
        ) : null
      }
    >
      {editingNow ? (
        <FavouriteReorderList
          rows={favourites.map((favourite) => ({
            id: favourite.id,
            leading: <FavouriteLeading favourite={favourite} />,
            title: favouriteTitle(favourite),
          }))}
          onMove={(change) => reorder({ ...change, method: "drag" })}
          onStep={(id, direction) => move(id, direction)}
        />
      ) : (
        favourites.map((favourite, index) => (
          <HomeFavouriteRow
            key={favourite.id}
            favourite={favourite}
            favourites={actions}
            placement={{ count: favourites.length, id: favourite.id, index }}
            circleCounts={circleCounts}
          />
        ))
      )}
    </ListSection>
  );
};
