import type { BookmarkCustomEmoji, BookmarkRow } from "@/components/circles/bookmarkTypes";
import { m } from "@reintersect/copy/messages";
import {
  bookmarkHostname,
  normalizeBookmarkHref,
  TEAM_BOOKMARK_NAME_MAX_LENGTH,
} from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Either, Option } from "effect";
import { useState } from "react";
import { ScrollView } from "react-native";
import { BookmarkEmojiField } from "@/components/circles/BookmarkEmojiField";
import { BookmarkFolderSelect } from "@/components/circles/BookmarkFolderSelect";
import {
  type BookmarkEditorMode,
  type BookmarkFieldError,
  type BookmarkValues,
  bookmarkEditorCopy,
  bookmarkFieldsFilled,
  bookmarkKind,
  initialBookmarkParentId,
  parseBookmarkFields,
} from "@/components/circles/bookmarkForm";
import { FormField } from "@/components/native/FormField";
import { NativeSheet } from "@/components/native/NativeSheet";
import { TextField } from "@/components/native/TextField";

const LINK_PLACEHOLDER = "https://";

interface BookmarkEditorProps {
  mode: BookmarkEditorMode;
  folders: ReadonlyArray<BookmarkRow>;
  customEmoji: ReadonlyArray<BookmarkCustomEmoji>;
  onSave: (values: BookmarkValues) => Promise<boolean>;
  onClose: () => void;
}

export const BookmarkEditor = ({
  mode,
  folders,
  customEmoji,
  onSave,
  onClose,
}: BookmarkEditorProps) => {
  const [name, setName] = useState(mode.kind === "edit" ? mode.row.name : "");
  const [link, setLink] = useState(mode.kind === "edit" ? (mode.row.href ?? "") : "");
  const [emoji, setEmoji] = useState<string | null>(mode.kind === "edit" ? mode.row.emoji : null);
  const [parentId, setParentId] = useState<string | null>(initialBookmarkParentId(mode));
  const [fieldError, setFieldError] = useState<BookmarkFieldError | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const kind = bookmarkKind(mode);
  const copy = bookmarkEditorCopy(mode);
  const filled = bookmarkFieldsFilled({ kind, link, name });
  const dirty =
    mode.kind !== "edit" ||
    name !== mode.row.name ||
    link !== (mode.row.href ?? "") ||
    emoji !== mode.row.emoji ||
    parentId !== mode.row.parentId;
  const errorFor = (field: BookmarkFieldError["field"]) =>
    fieldError?.field === field ? fieldError.message : undefined;

  const save = async () => {
    if (pending) return;
    const fields = parseBookmarkFields({ kind, link, name });
    if (Either.isLeft(fields)) {
      setFieldError(fields.left);
      return;
    }

    setPending(true);
    setFieldError(null);
    setSaveError(null);
    const saved = await onSave({
      kind,
      ...fields.right,
      editId: mode.kind === "edit" ? mode.row.id : null,
      emoji,
      parentId: kind === "folder" ? null : parentId,
    });
    setPending(false);
    if (saved) {
      onClose();
      return;
    }
    setSaveError(
      mode.kind === "edit" ? m.circles_bookmarks_save_failed() : m.circles_bookmarks_add_failed(),
    );
  };

  return (
    <NativeSheet
      visible
      title={copy.title}
      dismissible={!pending}
      onClose={onClose}
      cancel={{ label: m.common_actions_cancel(), onPress: onClose, disabled: pending }}
      confirm={{
        label: copy.action,
        onPress: () => void save(),
        disabled: pending || !filled || !dirty,
      }}
    >
      <ScrollView
        testID="circleBookmarkEditorSheet"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName="pb-10"
      >
        {saveError ? (
          <Text
            accessibilityLiveRegion="polite"
            className="mx-4 mt-4 text-[13px] text-destructive leading-[18px]"
          >
            {saveError}
          </Text>
        ) : null}
        {kind === "link" ? (
          <FormField label={m.circles_bookmarks_link_label()} error={errorFor("link")}>
            <TextField
              value={link}
              onChangeText={(next) => {
                setLink(next);
                if (fieldError?.field === "link") setFieldError(null);
              }}
              onEndEditing={() => {
                if (name.trim() !== "") return;
                const suggested = bookmarkHostname(normalizeBookmarkHref(link));
                if (Option.isSome(suggested)) setName(suggested.value);
              }}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus={mode.kind === "addLink"}
              editable={!pending}
              invalid={fieldError?.field === "link"}
              accessibilityLabel={m.circles_bookmarks_link_label()}
              placeholder={LINK_PLACEHOLDER}
            />
          </FormField>
        ) : null}
        <FormField
          label={
            kind === "folder" ? m.circles_bookmarks_folder_name_label() : m.common_forms_name()
          }
          helper={
            mode.kind === "addFolder" ? m.circles_bookmarks_new_folder_description() : undefined
          }
          error={errorFor("name")}
        >
          <TextField
            value={name}
            onChangeText={(next) => {
              setName(next);
              if (fieldError?.field === "name") setFieldError(null);
            }}
            autoFocus={mode.kind === "addFolder"}
            editable={!pending}
            invalid={fieldError?.field === "name"}
            maxLength={TEAM_BOOKMARK_NAME_MAX_LENGTH}
            placeholder={m.common_forms_name()}
            accessibilityLabel={
              kind === "folder" ? m.circles_bookmarks_folder_name_label() : m.common_forms_name()
            }
          />
        </FormField>
        <BookmarkEmojiField
          emoji={emoji}
          customEmoji={customEmoji.filter((item) => item.deletedAt === null)}
          helper={kind === "link" ? m.circles_bookmarks_emoji_hint() : undefined}
          disabled={pending}
          onChange={setEmoji}
        />
        {kind === "link" && folders.length > 0 ? (
          <FormField label={m.circles_bookmarks_folder_field_label()}>
            <BookmarkFolderSelect
              folders={folders}
              value={parentId}
              disabled={pending}
              onChange={setParentId}
            />
          </FormField>
        ) : null}
      </ScrollView>
    </NativeSheet>
  );
};
