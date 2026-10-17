import type { AppStream } from "@/components/circles/types";
import type { AppStreamSubscriptions } from "./useAppStreamSubscriptions";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Bell, BellOff, Check } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AppStreamAvatar } from "@/components/circles/AppStreamAvatar";
import { unseenLabel } from "@/components/circles/appStreamUnseen";
import { FitSheetList } from "@/components/lists/FitSheetList";
import { GLASS_SHEET_GRABBER_CLEARANCE, GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { SHEET_ACTION_SIZE, SheetHeader } from "@/components/native/SheetHeader";
import { haptics } from "@/lib/haptics";
import { isStreamRevoked } from "./useAppStreamSubscriptions";

const AVATAR_SIZE = 20;

const GLYPH_SIZE = 16;

const OPTION_ROW_HEIGHT = 44;

const DIVIDER_HEIGHT = 9;

const LIST_PADDING = { paddingBottom: 16, paddingHorizontal: 8, paddingTop: 4 } as const;

const HEADER_RESERVE = GLASS_SHEET_GRABBER_CLEARANCE + SHEET_ACTION_SIZE + 24;

interface OptionRowProps {
  label: string;
  checked: boolean;
  onPress: () => void;
  stream?: AppStream;
  count?: number;
  testID: string;
}

const OptionRow = ({ label, checked, onPress, stream, count = 0, testID }: OptionRowProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="checkbox"
    accessibilityLabel={count > 0 ? `${label}, ${m.circles_apps_log_new_count({ count })}` : label}
    accessibilityState={{ checked }}
    onPress={() => {
      haptics.select();
      onPress();
    }}
    className="min-h-11 min-w-0 flex-1 flex-row items-center gap-2 rounded-lg px-3 py-2.5 active:bg-muted/50"
  >
    {stream === undefined ? null : <AppStreamAvatar stream={stream} size={AVATAR_SIZE} />}
    <Text numberOfLines={1} className="min-w-0 flex-1 text-[16px] text-foreground leading-5">
      {label}
    </Text>
    {stream !== undefined && isStreamRevoked(stream) ? (
      <View className="shrink-0 rounded-full bg-muted px-1.5 py-px">
        <Text className="font-medium text-[10px] text-muted-foreground leading-4">
          {m.common_status_revoked()}
        </Text>
      </View>
    ) : null}
    {count > 0 ? (
      <Text className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
        {unseenLabel(count)}
      </Text>
    ) : null}
    <View className={cn("shrink-0", !checked && "opacity-0")}>
      <Icon icon={Check} size={GLYPH_SIZE} tone="label" />
    </View>
  </Pressable>
);

interface StreamOption {
  readonly stream: AppStream;
  readonly checked: boolean;
  readonly count: number;
  readonly canSubscribe: boolean;
  readonly subscribed: boolean;
}

interface StreamOptionRowProps {
  option: StreamOption;
  onToggle: (streamId: string) => void;
  onToggleBell: (streamId: string) => void;
}

const StreamOptionRow = ({ option, onToggle, onToggleBell }: StreamOptionRowProps) => {
  const { stream, subscribed } = option;

  return (
    <View className="flex-row items-center gap-0.5">
      <OptionRow
        testID={`appLogStreamOption-${stream.id}`}
        label={stream.name}
        stream={stream}
        count={option.count}
        checked={option.checked}
        onPress={() => onToggle(stream.id)}
      />
      {option.canSubscribe ? (
        <Pressable
          testID={`appLogStreamBell-${stream.id}`}
          accessibilityRole="switch"
          accessibilityLabel={m.circles_apps_filter_stream_subscribed({ name: stream.name })}
          accessibilityState={{ checked: subscribed }}
          onPress={() => {
            haptics.select();
            onToggleBell(stream.id);
          }}
          className="size-11 shrink-0 items-center justify-center rounded-lg active:bg-muted/50"
        >
          <Icon
            icon={subscribed ? Bell : BellOff}
            size={GLYPH_SIZE}
            tone={subscribed ? "label" : "secondary"}
          />
        </Pressable>
      ) : (
        <View className="size-11 shrink-0" />
      )}
    </View>
  );
};

export interface AppLogStreamFilterSheetProps {
  open: boolean;
  streams: ReadonlyArray<AppStream>;
  selected: ReadonlyArray<string>;
  subscriptions: AppStreamSubscriptions;
  countFor: (streamId: string) => number;
  onToggle: (streamId: string) => void;
  onClear: () => void;
  onClose: () => void;
}

export const AppLogStreamFilterSheet = ({
  open,
  streams,
  selected,
  subscriptions,
  countFor,
  onToggle,
  onClear,
  onClose,
}: AppLogStreamFilterSheetProps) => {
  const options = Array.map(
    streams,
    (stream): StreamOption => ({
      stream,
      checked: selected.includes(stream.id),
      count: countFor(stream.id),
      canSubscribe: subscriptions.canSubscribe(stream.id),
      subscribed: subscriptions.isSubscribed(stream.id),
    }),
  );
  const estimate =
    LIST_PADDING.paddingTop +
    OPTION_ROW_HEIGHT +
    DIVIDER_HEIGHT +
    options.length * OPTION_ROW_HEIGHT +
    LIST_PADDING.paddingBottom;

  return (
    <GlassSheet open={open} onClose={onClose} testID="appLogStreamFilter">
      <SheetHeader
        title={m.circles_apps_filter_label()}
        confirm={{ label: m.common_actions_done(), onPress: onClose, variant: "plain" }}
      />
      <FitSheetList
        data={options}
        estimate={estimate}
        estimatedItemSize={OPTION_ROW_HEIGHT}
        reserved={HEADER_RESERVE}
        keyExtractor={({ stream }) => stream.id}
        contentContainerStyle={LIST_PADDING}
        ListHeaderComponent={
          <>
            <OptionRow
              testID="appLogStreamOption-all"
              label={m.circles_apps_filter_all()}
              checked={selected.length === 0}
              onPress={onClear}
            />
            <View className="mx-3 my-1 h-px bg-border/70" />
          </>
        }
        renderItem={({ item }) => (
          <StreamOptionRow option={item} onToggle={onToggle} onToggleBell={subscriptions.toggle} />
        )}
      />
    </GlassSheet>
  );
};
