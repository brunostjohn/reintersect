import type { JSONContent } from "@tiptap/core";
import type { ToolbarItem } from "@/components/editor/toolbarItems";
import type { GlassSheetHandle } from "@/components/native/GlassSheet";
import type { ComposerDraftSnapshot } from "./useComposerDraftSave";
import { m } from "@reintersect/copy/messages";
import { buildDocFromText, trimJsonContent } from "@reintersect/tiptap/isomorphic";
import { Text } from "@reintersect/ui-react-native";
import * as Sentry from "@sentry/react-native";
import { Array } from "effect";
import { useRouter } from "expo-router";
import { SmilePlus } from "lucide-react-native";
import { useRef, useState } from "react";
import { Keyboard, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EnrichedEditor } from "@/components/editor/EnrichedEditor";
import { EnrichedToolbarHeader } from "@/components/editor/EnrichedToolbar";
import { composerToolbarItems } from "@/components/editor/toolbarItems";
import { useResolveCustomEmojiShortcodes } from "@/components/emoji/useCustomEmojiSections";
import { useEmojiAtCursor } from "@/components/emoji/useEmojiAtCursor";
import { GifPickerSheet } from "@/components/gifs/GifPickerSheet";
import { appendAttachments } from "@/hooks/editor/appendAttachments";
import { useEnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { useCircleSelection } from "@/hooks/useCircleSelection";
import { useComposerSubmit } from "@/hooks/useComposerSubmit";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useImageAttachments } from "@/hooks/useImageAttachments";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useTheme } from "@/hooks/useTheme";
import { BeforePostSheet } from "./BeforePostSheet";
import { ComposerCircleChip, ComposerCircleNotice } from "./ComposerCircleField";
import { ComposerHeader } from "./ComposerHeader";
import { ComposerTray } from "./ComposerTray";
import { useBeforePost } from "./useBeforePost";
import { useComposerClose } from "./useComposerClose";
import { useComposerDraftSave } from "./useComposerDraftSave";
import { useComposerOpenFocus } from "./useComposerOpenFocus";
import { useComposerRevision } from "./useComposerRevision";
import { useDraftOwnership } from "./useDraftOwnership";

interface ComposerFormProps {
  initialTitle: string;
  onTitleChange: (title: string) => void;
  initialBodyHtml: string | undefined;
  initialBodyContent?: JSONContent;
  initialTrailingAttachments: readonly JSONContent[];
  initialTeamId?: string | null;
  draftId?: string;
  onBodyHtmlChange: (html: string) => void;
  attachmentDraftKey: string;
  onClearDrafts: (snapshot: ComposerDraftSnapshot) => void;
  onDiscardDrafts: () => void;
}

export const ComposerForm = ({
  initialTitle,
  onTitleChange,
  initialBodyHtml,
  initialBodyContent,
  initialTrailingAttachments,
  initialTeamId,
  draftId,
  onBodyHtmlChange,
  attachmentDraftKey,
  onClearDrafts,
  onDiscardDrafts,
}: ComposerFormProps) => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isCurrentOwner = useDraftOwnership(attachmentDraftKey);
  const [bodyText, setBodyText] = useState("");
  const bodyHtmlRef = useRef(initialBodyHtml);
  const beforePostSheetRef = useRef<GlassSheetHandle>(null);
  const titleRef = useRef<TextInput>(null);
  const resolveShortcodes = useResolveCustomEmojiShortcodes();

  const [title, setTitle] = useState(initialTitle);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);
  const [trailingAttachments, setTrailingAttachments] = useState([...initialTrailingAttachments]);
  const { circle, circles, settled: circlesSettled, setCircle } = useCircleSelection(initialTeamId);
  const images = useImageAttachments({ draftKey: attachmentDraftKey });
  const { attachments, buildImageNodes, pickImages, ready, removeAttachment, reset } = images;
  const files = useFileAttachments({ draftKey: `${attachmentDraftKey}:files` });
  const revision = useComposerRevision({
    attachments,
    files: files.files,
    teamId: circle?.teamId,
  });
  const composer = useEnrichedComposer({
    initialContent: initialBodyContent,
    draftHtml: initialBodyHtml,
    onHtmlChange: (html) => {
      bodyHtmlRef.current = html;
      revision.bump();
      onBodyHtmlChange(html);
    },
  });

  const attachmentCount = attachments.length + files.files.length + trailingAttachments.length;
  const attachmentsReady = ready && files.ready;
  const uploading = [...attachments, ...files.files].some(({ status }) => status === "uploading");
  const uploadFailed = images.failed || files.failed;
  const buildAttachmentNodes = () => [
    ...trailingAttachments,
    ...buildImageNodes(),
    ...files.buildFileNodes(),
  ];
  const resetAttachments = () => {
    reset();
    files.reset();
  };

  const draftSave = useComposerDraftSave({
    blocked: uploading,
    draftId,
    getRevision: revision.getRevision,
    isCurrentOwner,
    onSaved: (snapshot) => {
      onClearDrafts(snapshot);
      resetAttachments();
    },
    readContent: async () => {
      const body = await composer.getContentForSubmit();
      if (!body) return null;
      return {
        content: appendAttachments(body, buildAttachmentNodes()),
        snapshot: { bodyHtml: bodyHtmlRef.current, title },
        teamId: circle?.teamId ?? null,
        title: trimJsonContent(buildDocFromText(title.trim())),
      };
    },
  });
  const { pending, submit, submittable } = useComposerSubmit({
    attachmentCount,
    attachmentsReady,
    bodyIsEmpty: composer.isEmpty,
    buildAttachmentNodes,
    circle,
    getBodyDoc: composer.getContentForSubmit,
    resolveContent: resolveShortcodes,
    draftId: draftSave.publishedDraftId,
    isCurrentOwner,
    getDraftRevision: revision.getRevision,
    onSubmitted: (submitted) => {
      if (submitted !== revision.getRevision()) return;
      onClearDrafts({ bodyHtml: bodyHtmlRef.current, title });
      composer.clear();
      setTrailingAttachments([]);
      resetAttachments();
    },
    title,
  });
  const busy = pending || draftSave.saving;
  const openFocus = useComposerOpenFocus({ bodyRef: composer.ref, initialTitle, titleRef });
  const keyboardShown = useKeyboardVisible();
  const keyboardHeight = useKeyboardHeight();
  const keyboardInset = useAnimatedStyle(() => ({ paddingBottom: keyboardHeight.value }));

  const { leaveTo } = useComposerClose({
    busy,
    edited: revision.edited,
    hasContent: title.trim().length > 0 || !composer.isEmpty || attachmentCount > 0,
    onDiscard: () => {
      onDiscardDrafts();
      resetAttachments();
    },
    onSaveDraft: draftSave.save,
    savedDraft: draftId !== undefined,
    uploadFailed,
    uploading,
  });
  const beforePost = useBeforePost({
    content: bodyText,
    enabled: !busy,
    teamId: circle?.teamId,
    title,
  });

  const handleTitleChange = (next: string) => {
    revision.bump();
    setTitle(next);
    onTitleChange(next);
  };

  const removeTrailingAttachment = (index: number) => {
    if (busy) return;
    revision.bump();
    setTrailingAttachments((current) => current.filter((_, position) => position !== index));
  };

  const pickEmojiAtCursor = useEmojiAtCursor({ composer, teamId: circle?.teamId });

  const toolbarItems = Array.flatMap(
    composerToolbarItems({
      onAddImages: () => void pickImages().catch(Sentry.captureException),
      onAttachFile: () => void files.pickFiles(),
      onAddGif: () => {
        Keyboard.dismiss();
        setGifPickerOpen(true);
      },
    }),
    (item): ToolbarItem[] =>
      item.key === "gif"
        ? [
            {
              action: { kind: "press", onPress: pickEmojiAtCursor },
              icon: SmilePlus,
              key: "emoji",
              label: m.common_actions_insert_emoji(),
            },
            item,
          ]
        : [item],
  );

  return (
    <>
      <ComposerHeader
        title={draftId === undefined ? undefined : m.mobile_composer_edit_draft_title()}
        titleView={
          circles.length > 0 ? (
            <ComposerCircleChip
              circle={circle}
              circles={circles}
              disabled={busy}
              onSelect={(entry) => {
                revision.markEdited();
                setCircle(entry);
              }}
            />
          ) : undefined
        }
        busy={busy}
        onCancel={() => router.back()}
        post={{
          disabled: !submittable || draftSave.saving,
          onPress: () => void submit(),
        }}
      />
      <View className="flex-1 bg-elevated">
        <Animated.View className="flex-1" style={keyboardInset}>
          {draftId === undefined ? null : (
            <Text
              testID="composerDraftNotice"
              className="px-4 pt-2 text-[13px] text-muted-foreground"
            >
              {m.mobile_composer_saved_draft_notice()}
            </Text>
          )}
          <ComposerCircleNotice
            hasCircles={circles.length > 0}
            circlesSettled={circlesSettled}
            awaitingCircle={circle === null}
            hinted={circle === null && (title.trim().length > 0 || !composer.isEmpty)}
          />
          <TextInput
            ref={titleRef}
            testID="composerTitleInput"
            autoFocus={openFocus === "title"}
            value={title}
            onChangeText={handleTitleChange}
            editable={!busy}
            placeholder={m.composer_title_placeholder()}
            placeholderTextColor={theme.mutedForeground}
            selectionColor={theme.foreground}
            className="px-4 pt-4 pb-1 font-sans font-semibold text-[20px] text-foreground"
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => composer.ref.current?.focus()}
          />
          <View
            testID="composerBodyInput"
            className="flex-1 px-4 pt-2"
            style={{ paddingBottom: keyboardShown ? 8 : insets.bottom + 8 }}
          >
            <EnrichedToolbarHeader.Provider
              value={
                <ComposerTray
                  beforePost={beforePost}
                  onOpenBeforePost={() => {
                    Keyboard.dismiss();
                    beforePostSheetRef.current?.present();
                  }}
                  attachments={{
                    disabled: busy,
                    files: files.files,
                    images: attachments,
                    onRemoveFile: files.removeFile,
                    onRemoveImage: removeAttachment,
                    onRetryFile: files.retryFile,
                    onRetryImage: images.retryAttachment,
                    onRemoveTrailing: removeTrailingAttachment,
                    trailing: trailingAttachments,
                  }}
                />
              }
            >
              <EnrichedEditor
                composer={composer}
                disabled={busy}
                toolbarItems={toolbarItems}
                placeholder={m.mobile_composer_composerform_write_something()}
                testID="composerBodyEditor"
                surface="plain"
                reintersectMention="conversation"
                className="min-h-24 flex-1"
                inputProps={{
                  onChangeText: (event) => {
                    composer.inputProps.onChangeText?.(event);
                    setBodyText(event.nativeEvent.value);
                  },
                }}
              />
            </EnrichedToolbarHeader.Provider>
          </View>
        </Animated.View>
      </View>
      <BeforePostSheet
        sheetRef={beforePostSheetRef}
        beforePost={beforePost}
        teamId={circle?.teamId}
        onOpen={leaveTo}
      />
      <GifPickerSheet
        open={gifPickerOpen}
        onClose={() => setGifPickerOpen(false)}
        onPick={images.addGif}
      />
    </>
  );
};
