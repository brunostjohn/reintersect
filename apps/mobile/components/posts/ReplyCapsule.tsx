import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { getContentStatus } from "@reintersect/tiptap/isomorphic";
import { cn } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { Paperclip } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { EnrichedEditor } from "@/components/editor/EnrichedEditor";
import { SendButton } from "@/components/editor/SendButton";
import { MESSAGE_TOOLBAR_ITEMS } from "@/components/editor/toolbarItems";
import { GifPickerSheet } from "@/components/gifs/GifPickerSheet";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { UploadTray } from "@/components/uploads/UploadTray";
import { appendAttachments } from "@/hooks/editor/appendAttachments";
import { useEnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { useRestorableDraft } from "@/hooks/editor/useRestorableDraft";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useImageAttachments } from "@/hooks/useImageAttachments";

const SINGLE_LINE_MAX_HEIGHT = 40;

const INPUT_CLASS = "max-h-32 min-h-8 min-w-0 flex-1 justify-center";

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
  const readingRef = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);

  useEffect(() => {
    if (focusRequest === undefined) return;
    composer.ref.current?.focus();
  }, [focusRequest, composer.ref]);

  const hasContent = !composer.isEmpty || images.attachments.length > 0 || files.files.length > 0;
  const canSend = hasContent && images.ready && files.ready && !sendBlocked;
  const showAccessory = focused || hasContent || keepAccessory;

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

    const withAttachments = appendAttachments(doc, [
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

  const sendButton =
    hasContent || prefixContent !== undefined ? (
      <SendButton
        testID="sendReplyButton"
        label={m.mobile_posts_replyinput_send_reply()}
        disabled={!canSend}
        onPress={() => void handleSend()}
      />
    ) : null;

  const attachButton = (
    <View className="flex-row items-center gap-1">
      <NativeDropdown items={attachItems} label={m.mobile_files_choose_attachment()}>
        <View
          testID="replyAttachButton"
          accessibilityRole="button"
          accessibilityLabel={m.mobile_files_choose_attachment()}
          className="size-8 items-center justify-center"
        >
          <Icon icon={Paperclip} size={20} tone="secondary" />
        </View>
      </NativeDropdown>
      {showAccessory ? accessory : null}
    </View>
  );

  return (
    <View>
      <EnrichedEditor
        composer={composer}
        toolbarItems={MESSAGE_TOOLBAR_ITEMS}
        toolbarWhenFocusedOnly
        placeholder={placeholder}
        testID="replyInput"
        reintersectMention="reply"
        className={cn(INPUT_CLASS, expanded ? "px-3.5 py-2" : "px-1.5")}
        inputProps={{
          onBlur: () => setFocused(false),
          onFocus: () => setFocused(true),
          onChangeText: (event) => {
            draft.onChangeText(event);
            if (event.nativeEvent.value.length > 0) onTyping();
          },
        }}
        header={<UploadTray images={images} files={files} inline />}
        onInputHeightChange={(height) => setExpanded(height > SINGLE_LINE_MAX_HEIGHT)}
        leadingAccessory={expanded ? null : attachButton}
        trailingAccessory={
          expanded ? (
            <View className="flex-row items-end gap-1">
              {attachButton}
              {sendButton}
            </View>
          ) : (
            sendButton
          )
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
