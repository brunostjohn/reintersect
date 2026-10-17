import type { LucideIcon } from "lucide-react-native";
import type { AppStream } from "@/components/circles/types";
import type { AppStreamsSubscribed } from "./types";
import type { AppStreamSubscriptions } from "./useAppStreamSubscriptions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Bell, BellOff, BellPlus, ChevronDown, Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AppStreamAvatar } from "@/components/circles/AppStreamAvatar";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const MAX_STACKED_AVATARS = 3;

const AVATAR_SIZE = 16;

const BELL_SIZE = 15;

const BELL_ICONS: Record<AppStreamsSubscribed, LucideIcon> = {
  all: Bell,
  none: BellOff,
  some: BellPlus,
};

const CHECKED: Record<AppStreamsSubscribed, boolean | "mixed"> = {
  all: true,
  none: false,
  some: "mixed",
};

const streamFilterLabel = (chosen: ReadonlyArray<Pick<AppStream, "name">>) => {
  const [only] = chosen;

  if (only === undefined) return m.circles_apps_filter_all();

  return chosen.length === 1 ? only.name : m.circles_apps_filter_count({ count: chosen.length });
};

const subscribeAllHint = ({
  subscribed,
  count,
  total,
}: Pick<AppStreamSubscriptions, "subscribed" | "count" | "total">) => {
  if (subscribed === "all") return m.circles_apps_unsubscribe_all();
  if (subscribed === "none") return m.circles_apps_subscribe_all();

  return m.circles_apps_subscribe_others({ count: total - count });
};

export interface AppLogToolbarProps {
  streams: ReadonlyArray<AppStream>;
  selected: ReadonlyArray<string>;
  subscriptions: AppStreamSubscriptions;
  canAdd: boolean;
  onFilter: () => void;
  onAdd: () => void;
}

export const AppLogToolbar = ({
  streams,
  selected,
  subscriptions,
  canAdd,
  onFilter,
  onAdd,
}: AppLogToolbarProps) => {
  const chosen = streams.filter(({ id }) => selected.includes(id));
  const filtered = chosen.length > 0;

  return (
    <View className="flex-row items-center gap-1.5 px-3 pt-3 pb-1" testID="appLogToolbar">
      <Pressable
        testID="appLogStreamFilterButton"
        accessibilityRole="button"
        accessibilityLabel={m.circles_apps_filter_label()}
        accessibilityValue={{ text: streamFilterLabel(chosen) }}
        onPress={() => {
          haptics.tap();
          onFilter();
        }}
        className={cn(
          "-ml-1.5 h-9 min-w-0 shrink flex-row items-center gap-1.5 rounded-md px-2.5",
          filtered ? "bg-muted" : "active:bg-muted/60",
        )}
        style={{ borderCurve: "continuous" }}
      >
        {filtered ? (
          <View className="shrink-0 flex-row items-center">
            {chosen.slice(0, MAX_STACKED_AVATARS).map((stream, index) => (
              <View
                key={stream.id}
                className="rounded-full border-2 border-muted"
                style={index === 0 ? undefined : { marginLeft: -6 }}
              >
                <AppStreamAvatar stream={stream} size={AVATAR_SIZE} />
              </View>
            ))}
          </View>
        ) : null}
        <Text
          numberOfLines={1}
          className={cn(
            "max-w-36 shrink font-medium font-sans text-[13px] leading-5",
            filtered ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {streamFilterLabel(chosen)}
        </Text>
        <Icon icon={ChevronDown} size={14} />
      </Pressable>
      <View className="ml-auto shrink-0 flex-row items-center gap-1.5">
        {subscriptions.total > 0 ? (
          <Pressable
            testID="appLogSubscribeAll"
            accessibilityRole="switch"
            accessibilityLabel={subscribeAllHint(subscriptions)}
            accessibilityState={{ checked: CHECKED[subscriptions.subscribed] }}
            onPress={() => {
              haptics.select();
              subscriptions.toggleAll();
            }}
            className="size-9 items-center justify-center rounded-md active:bg-muted/60"
            style={{ borderCurve: "continuous" }}
          >
            <Icon
              icon={BELL_ICONS[subscriptions.subscribed]}
              size={BELL_SIZE}
              tone={subscriptions.subscribed === "all" ? "label" : "secondary"}
            />
          </Pressable>
        ) : null}
        {canAdd ? (
          <Pressable
            testID="appLogAdd"
            accessibilityRole="button"
            accessibilityLabel={m.circles_apps_empty_add()}
            onPress={() => {
              haptics.tap();
              onAdd();
            }}
            className="size-9 items-center justify-center rounded-md active:bg-muted/60"
            style={{ borderCurve: "continuous" }}
          >
            <Icon icon={Plus} size={16} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};
