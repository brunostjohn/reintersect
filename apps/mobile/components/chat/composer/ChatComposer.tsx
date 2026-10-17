import type { EditorDraftScope } from "@reintersect/zero/helpers";
import type { ReactNode } from "react";
import type { ChatReplyTarget, ChatSurface } from "@/components/chat/model/surface";
import type { KlipyGif } from "@/lib/gifs/types";
import type { ChatComposerSheet } from "./ChatComposerSheets";
import { captureException } from "@sentry/react-native";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useSurfaceMentions,
  useSurfaceReintersectMention,
  useSurfaceWritable,
} from "@/components/chat/model/surfaceHooks";
import { EnrichedEditor, FORMATTING_BAR_SPACE } from "@/components/editor/EnrichedEditor";
import { MESSAGE_TOOLBAR_ITEMS } from "@/components/editor/toolbarItems";
import { useEmojiPicker } from "@/components/emoji/EmojiPickerProvider";
import { KeyboardBar } from "@/components/KeyboardBar";
import { useSyncedDraft } from "@/hooks/editor/useSyncedDraft";
import { useTypingBroadcast } from "@/hooks/useRealtimeActivity";
import { haptics } from "@/lib/haptics";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";
import { pickDocuments } from "./attachmentSources";
import { ChatAttachmentRail } from "./ChatAttachmentRail";
import { ChatComposerActions } from "./ChatComposerActions";
import { ChatComposerSheets } from "./ChatComposerSheets";
import { ChatReplyCard } from "./ChatReplyCard";
import { insertAtSelection } from "./insertAtSelection";
import { useChatAttachments } from "./useChatAttachments";
import { useChatComposerInput } from "./useChatComposerInput";
import { useChatComposerSend } from "./useChatComposerSend";
import { useMentionShareGate } from "./useMentionShareGate";

const KEYBOARD_GAP = 8;
const RESTING_GLASS_HEIGHT = 88;

const bottomPadding = (safeBottom: number) => Math.max(KEYBOARD_GAP, safeBottom);

export const useChatComposerRestHeight = () => {
  const insets = useSafeAreaInsets();

  return RESTING_GLASS_HEIGHT + bottomPadding(insets.bottom);
};

export interface ChatComposerDraftTarget {
  readonly scope: EditorDraftScope;
  readonly targetId: string;
  readonly teamId?: string | null;
}

export const chatComposerKey = ({ scope, targetId }: ChatComposerDraftTarget) =>
  `${scope}:${targetId}`;

export interface ChatComposerLayout {
  readonly height: number;
  readonly resting: boolean;
}

export interface ChatComposerProps {
  readonly surface: ChatSurface;
  readonly draft: ChatComposerDraftTarget;
  readonly placeholder: string;
  readonly replyTo: ChatReplyTarget | null;
  readonly onClearReply: () => void;
  readonly above?: ReactNode;
  readonly footer?: ReactNode;
  readonly polls?: boolean;
  readonly focusRequest?: number;
  readonly onSent?: (messageId: string) => void;
  readonly onHeightChange?: (layout: ChatComposerLayout) => void;
}

const ChatComposerBody = ({
  surface,
  draft,
  placeholder,
  replyTo,
  onClearReply,
  above,
  footer,
  focusRequest,
  onSent,
  onHeightChange,
}: ChatComposerProps) => {
  const insets = useSafeAreaInsets();
  const mentionScope = useSurfaceMentions(surface);
  const reintersect = useSurfaceReintersectMention(surface);
  const writable = useSurfaceWritable(surface);
  const typing = useTypingBroadcast(surface.typingScope);
  const { pickEmoji } = useEmojiPicker();
  const synced = useSyncedDraft({ ...draft, onRestore: () => input.expectProgrammaticText() });
  const { composer } = synced;
  const attachments = useChatAttachments();
  const input = useChatComposerInput({
    composer,
    latestHtml: synced.latestHtml,
    attachments,
    typing,
  });
  const gate = useMentionShareGate(mentionScope);
  const [sheet, setSheet] = useState<ChatComposerSheet>(null);
  const focused = useRef(false);
  const sender = useChatComposerSend({
    surface,
    composer,
    attachments,
    replyTo,
    restoreHtml: input.replaceHtml,
    guard: gate.guard,
    onDispatched: ({ id }) => {
      haptics.press();
      onClearReply();
      onSent?.(id);
    },
    onDraftSent: () => {
      typing.stop();
      synced.sent();
    },
  });
  const replyMessageId = replyTo?.messageId;

  useEffect(() => {
    if (replyMessageId !== undefined) composer.ref.current?.focus();
  }, [replyMessageId, composer.ref]);

  useLayoutEffect(() => {
    if (focusRequest !== undefined) composer.ref.current?.focus();
  }, [focusRequest, composer.ref]);

  const sendDraft = () => {
    if (writable.current) void sender.sendDraft();
  };

  const sendGif = (gif: KlipyGif) => {
    if (writable.current) sender.sendGif(gif);
  };

  const pickFiles = () => pickDocuments().then(attachments.add).catch(captureException);

  const openSheet = (next: ChatComposerSheet) => {
    composer.ref.current?.blur();
    setSheet(next);
  };

  const pickEmojiAtCursor = () => {
    const selection = { ...composer.selection.current };

    pickEmoji(
      (emoji) => {
        insertAtSelection({ editor: composer.ref.current, selection, text: emoji });
        composer.ref.current?.focus();
      },
      { customEmoji: "composer", teamId: surface.reactionTeamId },
    );
  };

  return (
    <KeyboardBar accessorySpace={FORMATTING_BAR_SPACE}>
      <ScrollEdgeEffect edge="bottom" floating pointerEvents="box-none">
        <View
          onLayout={(event) =>
            onHeightChange?.({
              height: Math.ceil(event.nativeEvent.layout.height) - FORMATTING_BAR_SPACE,
              resting: !focused.current && replyTo === null && !attachments.hasAttachments,
            })
          }
          className="px-4"
          style={{ paddingBottom: bottomPadding(insets.bottom) }}
          testID="chatComposer"
        >
          <EnrichedEditor
            composer={composer}
            toolbarItems={MESSAGE_TOOLBAR_ITEMS}
            toolbarWhenFocusedOnly
            placeholder={placeholder}
            testID="chatComposerInput"
            className="max-h-40 min-h-9 min-w-0 flex-1 justify-center px-1.5"
            reintersectMention={reintersect.hidden ? undefined : reintersect.surface}
            mentionScope={mentionScope}
            inputProps={{
              ...input.inputProps,
              onFocus: () => {
                focused.current = true;
              },
              onBlur: () => {
                focused.current = false;
              },
            }}
            header={
              <>
                {above}
                <ChatReplyCard target={replyTo} onClear={onClearReply} />
                <ChatAttachmentRail attachments={attachments} />
              </>
            }
            footer={
              <ChatComposerActions
                readyToSend={sender.canSend && writable.current}
                onPickPhotos={() => openSheet("photos")}
                onPickFiles={() => void pickFiles()}
                onPickEmoji={pickEmojiAtCursor}
                onPickGif={() => openSheet("gifs")}
                onSend={sendDraft}
              />
            }
            after={footer}
          />
        </View>
      </ScrollEdgeEffect>
      <ChatComposerSheets
        open={sheet}
        attachments={attachments}
        gate={gate}
        onClose={() => setSheet(null)}
        onPickGif={sendGif}
      />
    </KeyboardBar>
  );
};

const ChatComposerView = (props: ChatComposerProps) => (
  <ChatComposerBody key={chatComposerKey(props.draft)} {...props} />
);

export const ChatComposer = memo(ChatComposerView);
