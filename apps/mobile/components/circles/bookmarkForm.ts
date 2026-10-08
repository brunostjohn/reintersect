import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import { m } from "@reintersect/copy/messages";
import {
  bookmarkHostname,
  normalizeBookmarkHref,
  TeamBookmarkHrefSchema,
  TeamBookmarkNameSchema,
} from "@reintersect/effect/schema";
import { Either, Option, Schema } from "effect";

export type BookmarkEditorMode =
  | { kind: "addLink"; parentId: string | null }
  | { kind: "addFolder" }
  | { kind: "edit"; row: BookmarkRow };

export type BookmarkKind = "link" | "folder";

export interface BookmarkValues {
  kind: BookmarkKind;
  name: string;
  href: string | null;
  emoji: string | null;
  parentId: string | null;
  editId: string | null;
}

export interface BookmarkFieldError {
  field: "name" | "link";
  message: string;
}

interface BookmarkFields {
  kind: BookmarkKind;
  name: string;
  link: string;
}

interface ParsedBookmarkFields {
  name: string;
  href: string | null;
}

export const bookmarkKind = (mode: BookmarkEditorMode): BookmarkKind =>
  mode.kind === "addFolder" || (mode.kind === "edit" && mode.row.kind === "folder")
    ? "folder"
    : "link";

export const bookmarkEditorCopy = (mode: BookmarkEditorMode) => {
  if (mode.kind === "addLink") {
    return { action: m.circles_bookmarks_add(), title: m.circles_bookmarks_add_title() };
  }
  if (mode.kind === "addFolder") {
    return { action: m.circles_bookmarks_create_folder(), title: m.circles_bookmarks_new_folder() };
  }
  return {
    action: m.common_actions_save(),
    title:
      mode.row.kind === "folder"
        ? m.circles_bookmarks_edit_folder_title()
        : m.circles_bookmarks_edit_title(),
  };
};

export const initialBookmarkParentId = (mode: BookmarkEditorMode) => {
  if (mode.kind === "addLink") return mode.parentId;
  if (mode.kind === "edit") return mode.row.parentId;
  return null;
};

const resolvedBookmarkName = ({ kind, name, link }: BookmarkFields) =>
  kind === "link" && name.trim() === ""
    ? Option.getOrElse(bookmarkHostname(normalizeBookmarkHref(link)), () => name)
    : name;

export const bookmarkFieldsFilled = (fields: BookmarkFields) =>
  resolvedBookmarkName(fields).trim() !== "" &&
  (fields.kind === "folder" || fields.link.trim() !== "");

export const parseBookmarkFields = ({
  kind,
  name,
  link,
}: BookmarkFields): Either.Either<ParsedBookmarkFields, BookmarkFieldError> => {
  const href =
    kind === "folder"
      ? Option.some(null)
      : Schema.decodeUnknownOption(TeamBookmarkHrefSchema)(normalizeBookmarkHref(link));
  if (Option.isNone(href)) {
    return Either.left({ field: "link", message: m.circles_bookmarks_issue_link() });
  }
  return Option.match(
    Schema.decodeUnknownOption(TeamBookmarkNameSchema)(resolvedBookmarkName({ kind, link, name })),
    {
      onNone: () =>
        Either.left<BookmarkFieldError>({
          field: "name",
          message:
            kind === "folder"
              ? m.circles_bookmarks_issue_folder_name()
              : m.circles_bookmarks_issue_name(),
        }),
      onSome: (parsedName) => Either.right({ href: href.value, name: parsedName }),
    },
  );
};
