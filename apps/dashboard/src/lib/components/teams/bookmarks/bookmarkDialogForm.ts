import type { BookmarkDialogMode } from "./bookmarkDialogState.svelte";
import type { BookmarkKind } from "./types";
import { m } from "@reintersect/copy/messages";
import {
  bookmarkHostname,
  normalizeBookmarkHref,
  TeamBookmarkHrefSchema,
  TeamBookmarkNameSchema,
} from "@reintersect/effect/schema";
import { Match, Option, Schema } from "effect";

export const NO_FOLDER_CHOICE = "__no_folder";
export const NEW_FOLDER_CHOICE = "__new_folder";

export type BookmarkFormField = "link" | "name" | "newFolderName";

export interface BookmarkFormError {
  readonly field: BookmarkFormField;
  readonly message: string;
}

export interface BookmarkFormValues {
  readonly link: string;
  readonly name: string;
  readonly emoji: string | null;
  readonly folderChoice: string;
}

export interface BookmarkDialogCopy {
  readonly title: string;
  readonly description: string | null;
  readonly action: string;
}

const decodeHref = Schema.decodeUnknownOption(TeamBookmarkHrefSchema);
const decodeName = Schema.decodeUnknownOption(TeamBookmarkNameSchema);

export const parseBookmarkLink = (link: string) => decodeHref(normalizeBookmarkHref(link));

export const suggestBookmarkName = (link: string) =>
  link.trim() === "" ? Option.none() : bookmarkHostname(normalizeBookmarkHref(link));

export const parseBookmarkName = (name: string) => decodeName(name);

interface NextBookmarkNameOptions {
  readonly current: string;
  readonly lastSuggestion: string;
  readonly title: string;
}

export const nextBookmarkName = ({ current, lastSuggestion, title }: NextBookmarkNameOptions) =>
  title.trim() !== "" && (current.trim() === "" || current === lastSuggestion) ? title : current;

export const folderIdForChoice = (choice: string) =>
  choice === NO_FOLDER_CHOICE || choice === NEW_FOLDER_CHOICE ? null : choice;

export const bookmarkFormKind = (mode: BookmarkDialogMode): BookmarkKind =>
  Match.value(mode).pipe(
    Match.discriminatorsExhaustive("kind")({
      add: () => "link" as const,
      newFolder: () => "folder" as const,
      edit: ({ bookmark }) => bookmark.kind,
    }),
  );

export const initialBookmarkForm = (mode: BookmarkDialogMode): BookmarkFormValues =>
  Match.value(mode).pipe(
    Match.discriminatorsExhaustive("kind")({
      add: ({ parentId }) => ({
        link: "",
        name: "",
        emoji: null,
        folderChoice: parentId ?? NO_FOLDER_CHOICE,
      }),
      newFolder: () => ({ link: "", name: "", emoji: null, folderChoice: NO_FOLDER_CHOICE }),
      edit: ({ bookmark }) => ({
        link: bookmark.href ?? "",
        name: bookmark.name,
        emoji: bookmark.emoji,
        folderChoice: bookmark.parentId ?? NO_FOLDER_CHOICE,
      }),
    }),
  );

export const bookmarkDialogCopy = (mode: BookmarkDialogMode): BookmarkDialogCopy =>
  Match.value(mode).pipe(
    Match.discriminatorsExhaustive("kind")({
      add: () => ({
        title: m.circles_bookmarks_add_title(),
        description: m.circles_bookmarks_add_description(),
        action: m.circles_bookmarks_add(),
      }),
      newFolder: () => ({
        title: m.circles_bookmarks_new_folder(),
        description: m.circles_bookmarks_new_folder_description(),
        action: m.circles_bookmarks_create_folder(),
      }),
      edit: ({ bookmark }) => ({
        title:
          bookmark.kind === "folder"
            ? m.circles_bookmarks_edit_folder_title()
            : m.circles_bookmarks_edit_title(),
        description: null,
        action: m.common_actions_save(),
      }),
    }),
  );

interface ValidateBookmarkFormOptions {
  readonly mode: BookmarkDialogMode["kind"];
  readonly kind: BookmarkKind;
  readonly link: string;
  readonly name: string;
  readonly folderChoice: string;
  readonly newFolderName: string;
}

const failWhen = (failed: boolean, error: BookmarkFormError) =>
  Option.liftPredicate(error, () => failed);

export const validateBookmarkForm = ({
  mode,
  kind,
  link,
  name,
  folderChoice,
  newFolderName,
}: ValidateBookmarkFormOptions) =>
  Option.firstSomeOf([
    failWhen(kind === "link" && Option.isNone(parseBookmarkLink(link)), {
      field: "link",
      message: m.circles_bookmarks_issue_link(),
    }),
    failWhen(Option.isNone(parseBookmarkName(name)), {
      field: "name",
      message: m.circles_bookmarks_issue_name(),
    }),
    failWhen(
      mode === "add" &&
        kind === "link" &&
        folderChoice === NEW_FOLDER_CHOICE &&
        Option.isNone(parseBookmarkName(newFolderName)),
      { field: "newFolderName", message: m.circles_bookmarks_issue_folder_name() },
    ),
  ]);

export const deleteFolderDescription = ({ name, count }: { name: string; count: number }) => {
  if (count === 0) return m.circles_bookmarks_delete_folder_description({ name });

  return m.circles_bookmarks_delete_folder_with_children({ name, count });
};
