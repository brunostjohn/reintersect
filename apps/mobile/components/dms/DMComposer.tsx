import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { Paperclip, SendHorizontal } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDM } from "@/components/dms/dmContext";
import { PhotoDrawer } from "@/components/dms/PhotoDrawer";
import { useDMSend } from "@/components/dms/useDMSend";
import { EnrichedEditor } from "@/components/editor/EnrichedEditor";
import { SendButton } from "@/components/editor/SendButton";
import { MESSAGE_TOOLBAR_ITEMS } from "@/components/editor/toolbarItems";
import { GifPickerSheet } from "@/components/gifs/GifPickerSheet";
import { KeyboardBar } from "@/components/KeyboardBar";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { TypingIndicator } from "@/components/TypingIndicator";
import { UploadTray } from "@/components/uploads/UploadTray";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

export const DM_COMPOSER_INITIAL_HEIGHT = 88;

const INPUT_MIN_HEIGHT = { minHeight: 32 };
const KEYBOARD_GAP = 8;

const styles = StyleSheet.create({
  attach: { bottom: 6, left: 6, position: "absolute" },
});

const bottomPadding = (safeBottom: number) => Math.max(KEYBOARD_GAP, safeBottom);

export const useDMComposerListInset = (composerHeight: number) => {
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();

  return keyboardVisible
    ? composerHeight - bottomPadding(insets.bottom) + KEYBOARD_GAP
    : composerHeight;
};

export interface DMComposerProps {
  onHeightChange: (height: number) => void;
}

export const DMComposer = ({ onHeightChange }: DMComposerProps) => {
  const insets = useSafeAreaInsets();
  const { partnerId } = useDM();
  const { attachments, canSend, composer, files, onChangeText, send } = useDMSend();
  const [photoDrawerOpen, setPhotoDrawerOpen] = useState(false);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);

  const attachItems = [
    {
      icon: "image" as const,
      label: m.mobile_files_choose_photo(),
      onPress: () => {
        composer.ref.current?.blur();
        setPhotoDrawerOpen(true);
      },
    },
    {
      icon: "file" as const,
      label: m.mobile_files_choose_file(),
      onPress: () => {
        composer.ref.current?.blur();
        files.pickFiles().catch(captureException);
      },
    },
    {
      icon: "image-play" as const,
      label: m.editor_media_picker_gifs(),
      onPress: () => {
        composer.ref.current?.blur();
        setGifPickerOpen(true);
      },
    },
  ];

  return (
    <KeyboardBar>
      <ScrollEdgeEffect edge="bottom" floating pointerEvents="box-none">
        <View
          onLayout={(event) => onHeightChange(Math.ceil(event.nativeEvent.layout.height))}
          className="px-4"
          style={{ paddingBottom: bottomPadding(insets.bottom) }}
        >
          <TypingIndicator scope={{ kind: "message", memberId: partnerId }} className="px-1 pb-2" />
          <UploadTray images={attachments} files={files} />
          <EnrichedEditor
            composer={composer}
            toolbarItems={MESSAGE_TOOLBAR_ITEMS}
            toolbarWhenFocusedOnly
            placeholder={m.dms_composer_placeholder()}
            testID="dmComposerInput"
            className="max-h-32 min-w-0 flex-1 py-1 pr-2.5 pl-9"
            inputContainerStyle={INPUT_MIN_HEIGHT}
            inputProps={{ onChangeText }}
            trailingAccessory={
              <>
                <View style={styles.attach}>
                  <NativeDropdown items={attachItems}>
                    <View
                      testID="dmAttachButton"
                      accessible
                      accessibilityLabel={m.dms_composer_attach()}
                      accessibilityRole="button"
                      className="size-8 items-center justify-center rounded-full"
                    >
                      <Icon icon={Paperclip} size={20} tone="secondary" />
                    </View>
                  </NativeDropdown>
                </View>
                <SendButton
                  testID="dmSendButton"
                  label={m.common_actions_send_message()}
                  icon={SendHorizontal}
                  iconSize={16}
                  disabled={!canSend}
                  onPress={() => void send()}
                />
              </>
            }
          />
        </View>
      </ScrollEdgeEffect>
      <PhotoDrawer
        open={photoDrawerOpen}
        attachments={attachments}
        onClose={() => setPhotoDrawerOpen(false)}
      />
      <GifPickerSheet
        open={gifPickerOpen}
        onClose={() => setGifPickerOpen(false)}
        onPick={attachments.addGif}
      />
    </KeyboardBar>
  );
};
