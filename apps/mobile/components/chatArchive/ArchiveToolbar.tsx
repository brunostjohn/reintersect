import type { ArchiveChannel } from "./types";
import { m } from "@reintersect/copy/messages";
import { THEME } from "@reintersect/ui-react-native";
import { Stack } from "expo-router";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

export interface ArchiveToolbarProps {
  channels: ReadonlyArray<ArchiveChannel>;
  selectedChannelIds: ReadonlyArray<string>;
  onToggleChannel: (sourceChannelId: string) => void;
  canJump: boolean;
  onJump: () => void;
  anchored: boolean;
  onLatest: () => void;
}

export const ArchiveToolbar = ({
  channels,
  selectedChannelIds,
  onToggleChannel,
  canJump,
  onJump,
  anchored,
  onLatest,
}: ArchiveToolbarProps) => {
  const filtered = selectedChannelIds.length > 0;

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon={NATIVE_ICONS["arrow-down-to-line"]}
        iconRenderingMode="template"
        accessibilityLabel={m.ui_scroll_button_latest()}
        hidden={!anchored}
        onPress={onLatest}
      />
      <Stack.Toolbar.Button
        icon={NATIVE_ICONS["calendar-days"]}
        iconRenderingMode="template"
        accessibilityLabel={m.chat_archive_jump_to_date()}
        hidden={!canJump}
        onPress={onJump}
      />
      <Stack.Toolbar.Menu
        icon={NATIVE_ICONS["list-filter"]}
        iconRenderingMode="template"
        accessibilityLabel={m.chat_archive_filter_by_channel()}
        hidden={channels.length < 2}
        variant={filtered ? "prominent" : "plain"}
        tintColor={filtered ? THEME.light.mutedForeground : undefined}
      >
        <Stack.Toolbar.Menu inline title={m.chat_archive_filter_by_channel()}>
          {channels.map((channel) => (
            <Stack.Toolbar.MenuAction
              key={channel.sourceChannelId}
              isOn={selectedChannelIds.includes(channel.sourceChannelId)}
              unstable_keepPresented
              onPress={() => onToggleChannel(channel.sourceChannelId)}
            >
              {m.palette_row_slack_channel({ channel: channel.name })}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      </Stack.Toolbar.Menu>
    </Stack.Toolbar>
  );
};
