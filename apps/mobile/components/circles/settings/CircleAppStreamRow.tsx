import type { AppStream } from "@/components/circles/types";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { appStreamActivity } from "@reintersect/zero/helpers";
import { Ellipsis } from "lucide-react-native";
import { View } from "react-native";
import { AppStreamAvatar } from "@/components/circles/AppStreamAvatar";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { GroupedSeparator } from "@/components/settings/GroupedRows";
import { useTimestamp } from "@/hooks/useTimestamp";

const AVATAR_SIZE = 32;

interface CircleAppStreamRowProps {
  stream: AppStream;
  items: NativeDropdownItem[];
  separator: boolean;
}

const isFailing = (lastFailureAt: number | null, lastEventAt: number | null) =>
  lastFailureAt !== null && (lastEventAt === null || lastFailureAt > lastEventAt);

export const CircleAppStreamRow = ({ stream, items, separator }: CircleAppStreamRowProps) => {
  const { lastEventAt } = appStreamActivity(stream);
  const failing = isFailing(stream.lastFailureAt, lastEventAt);
  const revoked = stream.revokedAt !== null;
  const lastEvent = useTimestamp(lastEventAt ?? Date.now());
  const delivery =
    stream.delivery === "instant"
      ? m.settings_circle_apps_delivery_instant()
      : m.settings_circle_apps_delivery_digest();
  const activity = lastEventAt === null ? m.settings_circle_apps_no_events() : lastEvent;
  const status = revoked ? m.common_status_revoked() : delivery;
  const detail = failing ? status : `${status} · ${activity}`;

  return (
    <NativeDropdown items={items} label={stream.name}>
      <View
        accessibilityRole="button"
        accessibilityLabel={`${stream.name}, ${detail}`}
        className="min-h-14 flex-row items-center gap-3 px-4 py-3"
      >
        <View className={cn(revoked && "opacity-60")}>
          <AppStreamAvatar stream={stream} size={AVATAR_SIZE} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="font-medium text-sm" numberOfLines={1}>
            {stream.name}
          </Text>
          <Text
            className="mt-px text-[13px] text-muted-foreground leading-[18px]"
            numberOfLines={2}
          >
            {detail}
            {failing ? (
              <Text className="text-[13px] text-destructive">
                {` · ${m.settings_circle_apps_last_event_failed()}`}
              </Text>
            ) : null}
          </Text>
        </View>
        <Icon icon={Ellipsis} size={16} tone="secondary" />
        {separator ? <GroupedSeparator /> : null}
      </View>
    </NativeDropdown>
  );
};
