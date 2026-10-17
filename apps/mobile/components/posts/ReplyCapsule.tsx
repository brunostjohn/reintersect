import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { getContentStatus } from "@reintersect/tiptap/isomorphic";
import { captureException } from "@sentry/react-native";
import { Paperclip, SmilePlus } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { EnrichedEditor } from "@/components/editor/EnrichedEditor";
import { SendButton } from "@/components/editor/SendButton";
import { MESSAGE_TOOLBAR_ITEMS } from "@/components/editor/toolbarItems";
import { useResolveCustomEmojiShortcodes } from "@/components/emoji/useCustomEmojiSections";
import { useEmojiAtCursor } from "@/components/emoji/useEmojiAtCursor";
import { GifPickerSheet } from "@/components/gifs/GifPickerSheet";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { PRESENCE_EASE, PRESENCE_FAST_MS } from "@/components/native/presenceMotion";
import { UploadTray } from "@/components/uploads/UploadTray";
import { appendAttachments } from "@/hooks/editor/appendAttachments";
import { useEnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { useRestorableDraft } from "@/hooks/editor/useRestorableDraft";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useImageAttachments } from "@/hooks/useImageAttachments";

const INPUT_CLASS = "max-h-32 min-h-9 min-w-0 flex-1 justify-center px-1.5";

const ACTION_ICON_SIZE = 16;
const SEND_ICON_SIZE = 16;

const alertReadFailed = () =>
  Alert.alert(m.mobile_composer_read_failed_title(), m.mobile_composer_read_failed());

export interface ReplyCapsuleProps {
  placeholder: string;
  focusRequest?: string;
  prefixContent?: (content: JSONContent) => JSONContent;
  accessory?: ReactNode;
  keepAccessory?: boolean;
  sendBlocked?: boolean;
  onSend: (content: JSONContent, restoreDraft: () => boolean) => void;
  onTyping: () => void;
  onHtmlChange?: (html: string) => void;
}

export const ReplyCapsule = ({
  placeholder,
  focusRequest,
  prefixContent,
  accessory,
  keepAccessory = false,
  sendBlocked = false,
  onSend,
  onTyping,
  onHtmlChange,
}: ReplyCapsuleProps) => {
  const composer = useEnrichedComposer({ onHtmlChange });
  const images = useImageAttachments();
  const files = useFileAttachments();
  const draft = useRestorableDraft({ composer, files, images });
  const pickEmojiAtCursor = useEmojiAtCursor({ composer });
  const resolveShortcodes = useResolveCustomEmojiShortcodes();
  const readingRef = useRef(false);
  const [focused, setFocused] = useState(false);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);

  useEffect(() => {
    if (focusRequest === undefined) return;
    composer.ref.current?.focus();
  }, [focusRequest, composer.ref]);

  const hasContent = !composer.isEmpty || images.attachments.length > 0 || files.files.length > 0;
  const canSend = hasContent && images.ready && files.ready && !sendBlocked;
  const showAccessory = focused || hasContent || keepAccessory;
  const accessoryShown = useSharedValue(showAccessory ? 1 : 0);
  const accessoryStyle = useAnimatedStyle(() => ({ opacity: accessoryShown.get() }));

  useEffect(() => {
    accessoryShown.set(
      withTiming(showAccessory ? 1 : 0, { duration: PRESENCE_FAST_MS, easing: PRESENCE_EASE }),
    );
  }, [accessoryShown, showAccessory]);

  const attachItems: NativeDropdownItem[] = [
    {
      label: m.mobile_files_choose_photo(),
      onPress: () => void images.pickImages().catch(captureException),
      icon: "image",
    },
    {
      label: m.mobile_files_choose_file(),
      onPress: () => void files.pickFiles(),
      icon: "file",
    },
    {
      label: m.editor_media_picker_gifs(),
      onPress: () => {
        composer.ref.current?.blur();
        setGifPickerOpen(true);
      },
      icon: "image-play",
    },
  ];

  const readDraft = async () => {
    readingRef.current = true;
    try {
      return await composer.getContentForSubmit();
    } finally {
      readingRef.current = false;
    }
  };

  const handleSend = async () => {
    if (!canSend || readingRef.current) return;
    const doc = await readDraft();
    if (!doc) {
      alertReadFailed();
      return;
    }

    const withAttachments = appendAttachments(resolveShortcodes(doc), [
      ...images.buildImageNodes(),
      ...files.buildFileNodes(),
    ]);
    const content = prefixContent ? prefixContent(withAttachments) : withAttachments;
    const status = getContentStatus(content);
    if (status.isEmpty) return;
    if (!status.ready) {
      alertReadFailed();
      return;
    }

    onSend(content, draft.capture(doc));
    draft.clear();
  };

  return (
    <View>
      <EnrichedEditor
        composer={composer}
        toolbarItems={MESSAGE_TOOLBAR_ITEMS}
        toolbarWhenFocusedOnly
        placeholder={placeholder}
        testID="replyInput"
        reintersectMention="reply"
        className={INPUT_CLASS}
        inputProps={{
          onBlur: () => setFocused(false),
          onFocus: () => setFocused(true),
          onChangeText: (event) => {
            draft.onChangeText(event);
            if (event.nativeEvent.value.length > 0) onTyping();
          },
        }}
        header={<UploadTray images={images} files={files} inline />}
        trailingAccessory={
          <View className="h-9 flex-row items-center gap-1">
            {accessory === undefined ? null : (
              <Animated.View
                style={accessoryStyle}
                pointerEvents={showAccessory ? "auto" : "none"}
                accessibilityElementsHidden={!showAccessory}
                importantForAccessibility={showAccessory ? "auto" : "no-hide-descendants"}
              >
                {accessory}
              </Animated.View>
            )}
            <NativeDropdown items={attachItems} label={m.mobile_files_choose_attachment()}>
              <View
                testID="replyAttachButton"
                accessible
                accessibilityRole="button"
                accessibilityLabel={m.mobile_files_choose_attachment()}
                className="size-9 items-center justify-center rounded-full"
              >
                <Icon icon={Paperclip} size={ACTION_ICON_SIZE} tone="secondary" />
              </View>
            </NativeDropdown>
            <Pressable
              testID="replyEmojiButton"
              accessibilityRole="button"
              accessibilityLabel={m.common_actions_insert_emoji()}
              onPress={pickEmojiAtCursor}
              className="size-9 items-center justify-center rounded-full active:bg-muted"
            >
              <Icon icon={SmilePlus} size={ACTION_ICON_SIZE} tone="secondary" />
            </Pressable>
            <SendButton
              testID="sendReplyButton"
              label={m.mobile_posts_replyinput_send_reply()}
              iconSize={SEND_ICON_SIZE}
              disabled={!canSend}
              onPress={() => void handleSend()}
            />
          </View>
        }
      />
      <GifPickerSheet
        open={gifPickerOpen}
        onClose={() => setGifPickerOpen(false)}
        onPick={images.addGif}
      />
    </View>
  );
};
