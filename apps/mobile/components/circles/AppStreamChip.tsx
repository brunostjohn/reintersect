import type { AppStream } from "@/components/circles/types";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators } from "@reintersect/zero";
import { useRouter } from "expo-router";
import { BellOff } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { AppStreamAvatar } from "@/components/circles/AppStreamAvatar";
import {
  isStreamSubscribed,
  unseenLabel,
  useAppStreamUnseen,
} from "@/components/circles/appStreamUnseen";
import { Chip } from "@/components/native/Chip";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { runMutation } from "@/lib/runMutation";

interface StreamChipTrailingProps {
  revoked: boolean;
  subscribed: boolean;
  count: number;
}

const StreamChipTrailing = ({ revoked, subscribed, count }: StreamChipTrailingProps) => (
  <>
    {revoked ? (
      <View className="rounded-full bg-muted px-1.5">
        <Text className="font-medium text-[10px] text-muted-foreground leading-4">
          {m.common_status_revoked()}
        </Text>
      </View>
    ) : null}
    {subscribed ? null : (
      <View accessible accessibilityLabel={m.circles_apps_chip_unsubscribed()}>
        <Icon icon={BellOff} size={12} tone="secondary" />
      </View>
    )}
    {count > 0 ? (
      <Text className="text-[11px] text-muted-foreground tabular-nums">{unseenLabel(count)}</Text>
    ) : null}
  </>
);

interface AppStreamChipProps {
  stream: AppStream;
  slug: string;
  teamId: string;
  membershipCreatedAt: number;
  canManage: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
  onCount: (id: string, count: number, complete: boolean) => void;
}

export const AppStreamChip = ({
  stream,
  slug,
  teamId,
  membershipCreatedAt,
  canManage,
  selected,
  onSelect,
  onCount,
}: AppStreamChipProps) => {
  const z = useZero();
  const router = useRouter();
  const subscribed = isStreamSubscribed(stream);
  const revoked = stream.revokedAt !== null;
  const { count, complete } = useAppStreamUnseen({
    counted: !revoked && (subscribed || selected),
    membershipCreatedAt,
    stream,
    teamId,
  });

  useEffect(() => {
    onCount(stream.id, count, complete);
  }, [stream.id, count, complete, onCount]);

  const menuItems: NativeContextMenuItem[] = [
    {
      label: subscribed
        ? m.mobile_posts_postheader_unsubscribe()
        : m.circles_apps_chip_menu_subscribed(),
      onPress: () =>
        runMutation(
          z.mutate(
            (subscribed ? mutators.appStream.unsubscribe : mutators.appStream.subscribe)({
              appStreamId: stream.id,
              id: createId(),
            }),
          ),
        ),
      icon: subscribed ? "bell-off" : "bell",
    },
    ...(canManage
      ? [
          {
            label: m.common_labels_settings(),
            onPress: () => router.push(`/circle/${slug}/settings/apps`),
            icon: "settings" as const,
          },
        ]
      : []),
  ];

  return (
    <NativeContextMenu items={menuItems} title={stream.name}>
      <View style={{ opacity: revoked || !subscribed ? 0.6 : 1 }}>
        <Chip
          label={stream.name}
          selected={selected}
          onPress={() => onSelect(stream.id)}
          leading={<AppStreamAvatar stream={stream} size={16} />}
          trailing={<StreamChipTrailing revoked={revoked} subscribed={subscribed} count={count} />}
        />
      </View>
    </NativeContextMenu>
  );
};
