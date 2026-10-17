import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Paperclip, SmilePlus } from "lucide-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { SendButton } from "@/components/editor/SendButton";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon, useIconColor } from "@/components/native/Icon";
import { GifGlyph } from "./GifGlyph";

const ACTION_ICON_SIZE = 16;
const SEND_ICON_SIZE = 16;

const ActionGlyph = ({ icon }: { icon: LucideIcon }) => (
  <Icon icon={icon} size={ACTION_ICON_SIZE} tone="secondary" />
);

interface ActionButtonProps {
  readonly label: string;
  readonly testID: string;
  readonly onPress: () => void;
  readonly children: ReactNode;
}

const ActionButton = ({ label, testID, onPress, children }: ActionButtonProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    className="size-9 items-center justify-center rounded-full active:bg-muted"
  >
    {children}
  </Pressable>
);

export interface ChatComposerActionsProps {
  readonly readyToSend: boolean;
  readonly onPickPhotos: () => void;
  readonly onPickFiles: () => void;
  readonly onPickEmoji: () => void;
  readonly onPickGif: () => void;
  readonly onSend: () => void;
}

const ChatComposerActionsView = ({
  readyToSend,
  onPickPhotos,
  onPickFiles,
  onPickEmoji,
  onPickGif,
  onSend,
}: ChatComposerActionsProps) => {
  const glyphColor = useIconColor("secondary");
  const attachItems = [
    { icon: "image" as const, label: m.mobile_files_choose_photo(), onPress: onPickPhotos },
    { icon: "file" as const, label: m.mobile_files_choose_file(), onPress: onPickFiles },
  ];

  return (
    <View className="w-full flex-row items-center gap-1 px-1 pb-1">
      <View className="min-w-0 flex-1 flex-row items-center gap-0.5">
        <NativeDropdown items={attachItems}>
          <View
            testID="chatAttachButton"
            accessible
            accessibilityRole="button"
            accessibilityLabel={m.circle_chat_composer_attach()}
            className="size-9 items-center justify-center rounded-full"
          >
            <ActionGlyph icon={Paperclip} />
          </View>
        </NativeDropdown>
        <ActionButton
          testID="chatEmojiButton"
          label={m.common_actions_insert_emoji()}
          onPress={onPickEmoji}
        >
          <ActionGlyph icon={SmilePlus} />
        </ActionButton>
        <ActionButton
          testID="chatGifButton"
          label={m.circle_chat_composer_gif()}
          onPress={onPickGif}
        >
          <GifGlyph size={ACTION_ICON_SIZE} color={glyphColor} />
        </ActionButton>
      </View>
      <SendButton
        testID="chatSendButton"
        label={m.common_actions_send_message()}
        iconSize={SEND_ICON_SIZE}
        disabled={!readyToSend}
        onPress={onSend}
      />
    </View>
  );
};

export const ChatComposerActions = memo(ChatComposerActionsView);
