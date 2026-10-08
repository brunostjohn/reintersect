import type { AppStream } from "@/components/circles/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, ScrollView } from "react-native";
import { AppStreamChip } from "@/components/circles/AppStreamChip";
import { Chip } from "@/components/native/Chip";

export interface AppStreamFiltersProps {
  streams: ReadonlyArray<AppStream>;
  slug: string;
  teamId: string;
  membershipCreatedAt: number;
  canManage: boolean;
  selectedId: string | null;
  showAll: boolean;
  onSelect: (id: string | null) => void;
  onCount: (id: string, count: number, complete: boolean) => void;
  onToggleScope: () => void;
}

export const AppStreamFilters = ({
  streams,
  slug,
  teamId,
  membershipCreatedAt,
  canManage,
  selectedId,
  showAll,
  onSelect,
  onCount,
  onToggleScope,
}: AppStreamFiltersProps) => (
  <ScrollView
    horizontal
    testID="appStreamFilters"
    showsHorizontalScrollIndicator={false}
    contentContainerClassName="items-center gap-1.5 px-4 pt-6 pb-3"
  >
    <Chip
      label={m.common_labels_all()}
      selected={selectedId === null}
      onPress={() => onSelect(null)}
    />
    {streams.map((stream) => (
      <AppStreamChip
        key={stream.id}
        stream={stream}
        slug={slug}
        teamId={teamId}
        membershipCreatedAt={membershipCreatedAt}
        canManage={canManage}
        selected={stream.id === selectedId}
        onSelect={onSelect}
        onCount={onCount}
      />
    ))}
    {streams.some((stream) => stream.subscriptions?.subscribed === false) ? (
      <Pressable
        accessibilityRole="button"
        onPress={onToggleScope}
        className="min-h-11 justify-center px-2.5 active:opacity-60"
      >
        <Text className="text-footnote text-muted-foreground">
          {showAll ? m.circles_apps_strip_subscribed_only() : m.circles_apps_strip_show_all()}
        </Text>
      </Pressable>
    ) : null}
  </ScrollView>
);
