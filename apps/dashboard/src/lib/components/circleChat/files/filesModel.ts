import type { MessageAttachmentView } from "$lib/components/agents/model";
import type { TrayFileSource } from "$lib/components/circleChat/rowContent";
import type { CardSource, MemberSource, RowContext } from "$lib/components/circleChat/rowSources";
import type { ChatAuthor, TextSource } from "$lib/components/circleChat/types";
import { filePreviewKind } from "@reintersect/effect/types";
import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { Match, Option, pipe, String } from "effect";
import {
  attachmentView,
  messageContent,
  uploadPreview,
} from "$lib/components/circleChat/rowContent";
import { conversationTitle, memberAuthor } from "$lib/components/circleChat/rowLabels";

export const FILE_TYPES = ["media", "pdf", "doc", "sheet", "slides", "other"] as const;

export const FILES_TYPES = [
  "all",
  "media",
  "links",
  "pdf",
  "doc",
  "sheet",
  "slides",
  "other",
] as const;

export type FileType = (typeof FILE_TYPES)[number];

export type FilesType = (typeof FILES_TYPES)[number];

export const FILES_TYPE_PARAM = "type";

export interface FileSource extends TrayFileSource {
  readonly createdAt: number;
  readonly memberId: string;
  readonly member?: MemberSource | null | undefined;
  readonly comment?:
    | {
        readonly id: string;
        readonly postId: string | null;
        readonly content?: unknown;
        readonly post?:
          | { readonly card?: Pick<CardSource, "titleText" | "titleSource"> | null | undefined }
          | null
          | undefined;
      }
    | null
    | undefined;
}

export type FilePlace =
  | {
      readonly kind: "conversation";
      readonly postId: string;
      readonly title: string | null;
      readonly titleSource: TextSource;
    }
  | { readonly kind: "chat"; readonly messageId: string };

export interface FileItem {
  readonly id: string;
  readonly type: FileType;
  readonly view: MessageAttachmentView;
  readonly excerpt: string | null;
  readonly sharedBy: ChatAuthor;
  readonly sharedAt: number;
  readonly place: FilePlace | null;
}

const ASPECT_MIN = 0.6;
const ASPECT_MAX = 2.2;
const ASPECT_FALLBACK = 4 / 3;

const isFilesType = (value: string | null): value is FilesType =>
  FILES_TYPES.some((type) => type === value);

export const filesTypeFrom = (params: URLSearchParams): FilesType => {
  const value = params.get(FILES_TYPE_PARAM);

  return isFilesType(value) ? value : "all";
};

export const withFilesType = (url: URL, type: FilesType) => {
  const next = new URL(url);

  if (type === "all") next.searchParams.delete(FILES_TYPE_PARAM);
  else next.searchParams.set(FILES_TYPE_PARAM, type);

  return next;
};

export const filesQueryType = (type: Exclude<FilesType, "links">) =>
  type === "all" ? undefined : type;

export const filesSearchTerm = (search: string) =>
  pipe(
    String.trim(search).slice(0, SEARCH_TERM_MAX_LENGTH),
    String.trim,
    Option.liftPredicate(String.isNonEmpty),
    Option.getOrUndefined,
  );

export const fileType = ({ fileName, mimeType }: Pick<TrayFileSource, "fileName" | "mimeType">) =>
  mimeType.startsWith("video/")
    ? "media"
    : Match.value(filePreviewKind({ fileName, mimeType })).pipe(
        Match.when("image", (): FileType => "media"),
        Match.when("pdf", (): FileType => "pdf"),
        Match.whenOr("document", "text", "iwork", (): FileType => "doc"),
        Match.when("spreadsheet", (): FileType => "sheet"),
        Match.when("presentation", (): FileType => "slides"),
        Match.orElse((): FileType => "other"),
      );

const filePlace = (comment: FileSource["comment"]) =>
  pipe(
    Option.fromNullable(comment),
    Option.map(
      ({ id, postId, post }): FilePlace =>
        postId === null
          ? { kind: "chat", messageId: id }
          : {
              kind: "conversation",
              postId,
              title: pipe(
                Option.fromNullable(post?.card),
                Option.map(({ titleText }) => conversationTitle(titleText)),
                Option.getOrNull,
              ),
              titleSource: post?.card?.titleSource ?? "machine",
            },
    ),
    Option.getOrNull,
  );

export const fileShared = (row: FileSource, { viewerId }: Pick<RowContext, "viewerId">) => ({
  sharedBy: memberAuthor(row.member, { memberId: row.memberId, viewerId }),
  sharedAt: row.createdAt,
  place: filePlace(row.comment),
});

export const fileItem = (row: FileSource, context: RowContext): FileItem => ({
  id: row.id,
  type: fileType(row),
  view: attachmentView(row),
  excerpt:
    row.mimeType.startsWith("text/") && row.comment?.content !== undefined
      ? uploadPreview(messageContent(row.comment.content), row.id)
      : null,
  ...fileShared(row, context),
});

export const tileAspect = ({ width, height }: Pick<MessageAttachmentView, "width" | "height">) =>
  width !== undefined && height !== undefined && width > 0 && height > 0
    ? Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, width / height))
    : ASPECT_FALLBACK;
