import type { JSONContent } from "@tiptap/core";
import type { EditResult, EditSession } from "@/components/EditContentSheet";
import { m } from "@reintersect/copy/messages";
import { enrichedHtmlToContent, reconcileCodeBlockLanguages } from "@reintersect/tiptap/enriched";
import { getContentStatus, trimJsonContent } from "@reintersect/tiptap/isomorphic";
import { captureException } from "@sentry/react-native";
import { Either } from "effect";
import { useRef, useState } from "react";
import { Alert, TextInput, View } from "react-native";
import { ComposerAttachments } from "@/components/composer/ComposerAttachments";
import { EnrichedEditor } from "@/components/editor/EnrichedEditor";
import { EnrichedToolbarHeader } from "@/components/editor/EnrichedToolbar";
import {
  composerToolbarItems,
  MESSAGE_TOOLBAR_ITEMS,
  POST_TOOLBAR_ITEMS,
} from "@/components/editor/toolbarItems";
import { NativeSheet } from "@/components/native/NativeSheet";
import { SheetKeyboardPadding } from "@/components/native/SheetKeyboardPadding";
import { UploadFailedHint } from "@/components/uploads/UploadFailedHint";
import { useEnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { useFileAttachments } from "@/hooks/useFileAttachments";
import { useImageAttachments } from "@/hooks/useImageAttachments";
import { useTheme } from "@/hooks/useTheme";

const comparableBody = (html: string | undefined) =>
  Either.match(enrichedHtmlToContent(html ?? ""), {
    onLeft: () => html ?? "",
    onRight: (content) => JSON.stringify(trimJsonContent(content)),
  });

interface EditSheetBodyProps {
  session: Extract<EditSession, { kind: "edit" }>;
  onSaved: (result: EditResult) => void;
  onCancel: () => void;
}

export const EditSheetBody = ({ session, onSaved, onCancel }: EditSheetBodyProps) => {
  const theme = useTheme();
  const [editedBody, setEditedBody] = useState<string | null>(null);
  const composer = useEnrichedComposer({
    initialContent: session.body,
    onHtmlChange: (html) => setEditedBody(comparableBody(html)),
  });
  const images = useImageAttachments();
  const files = useFileAttachments();
  const [trailing, setTrailing] = useState(session.trailingAttachments);
  const [initialBody] = useState(() => comparableBody(composer.defaultValue));
  const titleEnabled = session.request.title !== undefined;
  const initialTitle = session.request.title ?? "";
  const [title, setTitle] = useState(initialTitle);
  const submitting = useRef(false);
  const attachmentCount = trailing.length + images.attachments.length + files.files.length;

  const handleSave = async () => {
    if (submitting.current) return;
    submitting.current = true;
    const parsed = await composer.getContentForSubmit();
    if (!parsed) {
      submitting.current = false;
      Alert.alert(m.mobile_edit_save_failed(), m.mobile_edit_read_failed());
      return;
    }

    const reconciled = reconcileCodeBlockLanguages({ next: parsed, previous: session.body });
    const attachments = [...trailing, ...images.buildImageNodes(), ...files.buildFileNodes()];
    const content: JSONContent = attachments.length
      ? { ...reconciled, content: [...(reconciled.content ?? []), ...attachments] }
      : reconciled;

    if (!getContentStatus(content).ready) {
      submitting.current = false;
      return;
    }
    onSaved({ content, title: title.trim() });
  };

  const attachmentsChanged =
    trailing.length !== session.trailingAttachments.length ||
    images.attachments.length > 0 ||
    files.files.length > 0;
  const dirty =
    session.request.unsaved === true ||
    attachmentsChanged ||
    (editedBody !== null && editedBody !== initialBody) ||
    title.trim() !== initialTitle.trim();
  const canSave =
    dirty &&
    images.ready &&
    files.ready &&
    !composer.encodingFailed &&
    (!composer.isEmpty || attachmentCount > 0) &&
    (!titleEnabled || title.trim().length > 0);

  const toolbarItems = composerToolbarItems({
    items: titleEnabled ? POST_TOOLBAR_ITEMS : MESSAGE_TOOLBAR_ITEMS,
    onAddImages: () => void images.pickImages().catch(captureException),
    onAttachFile: () => void files.pickFiles(),
  });

  return (
    <NativeSheet
      visible
      title={session.request.heading}
      onClose={onCancel}
      cancel={{
        label: m.common_actions_cancel(),
        accessibilityLabel: m.mobile_components_editsheetbody_cancel_editing(),
        onPress: onCancel,
        testID: "editContentCancel",
      }}
      confirm={{
        label: m.common_actions_save(),
        onPress: () => void handleSave(),
        disabled: !canSave,
        testID: "editContentSave",
      }}
    >
      <View testID="editContentSheet" className="flex-1">
        <SheetKeyboardPadding>
          {titleEnabled ? (
            <TextInput
              testID="editContentTitleInput"
              value={title}
              onChangeText={setTitle}
              placeholder={m.mobile_components_editsheetbody_title()}
              placeholderTextColor={theme.tertiary}
              selectionColor={theme.foreground}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => composer.ref.current?.focus()}
              className="px-4 py-3 font-sans font-semibold text-foreground text-title3"
            />
          ) : null}
          <View className="flex-1 px-4 pt-2">
            <EnrichedToolbarHeader.Provider
              value={
                attachmentCount > 0 ? (
                  <View>
                    <ComposerAttachments
                      disabled={false}
                      files={files.files}
                      images={images.attachments}
                      trailing={trailing}
                      onRemoveFile={files.removeFile}
                      onRemoveImage={images.removeAttachment}
                      onRemoveTrailing={(index) =>
                        setTrailing((current) =>
                          current.filter((_, position) => position !== index),
                        )
                      }
                      onRetryFile={files.retryFile}
                      onRetryImage={images.retryAttachment}
                    />
                    <UploadFailedHint
                      visible={images.failed || files.failed}
                      className="px-3 pb-2"
                    />
                  </View>
                ) : null
              }
            >
              <EnrichedEditor
                composer={composer}
                toolbarItems={toolbarItems}
                placeholder={
                  session.request.placeholder ?? m.mobile_components_editsheetbody_edit()
                }
                testID="editContentEditor"
                surface="plain"
                autoFocus
                className="min-h-24 flex-1"
              />
            </EnrichedToolbarHeader.Provider>
          </View>
        </SheetKeyboardPadding>
      </View>
    </NativeSheet>
  );
};
