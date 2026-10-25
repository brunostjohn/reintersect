import type { VoiceMemoAttrs } from "@reintersect/tiptap/isomorphic";
import type { CircleChatStreamRow } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { MessageAttachmentView } from "$lib/components/agents/model";
import type { VoiceMemoSource } from "$lib/components/circleChat/tray/types";
import type { AttachmentTrayItem } from "./types";
import {
  getVoiceMemoNodes,
  UPLOAD_NODE_TYPES,
} from "@reintersect/tiptap/isomorphic/contentHelpers";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic/plainText";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Option, Order, Predicate, pipe, Schema, String } from "effect";

type FileRow = NonNullable<CircleChatStreamRow["message"]>["attachments"][number];

export type TrayFileSource = Pick<
  FileRow,
  | "id"
  | "fileName"
  | "mimeType"
  | "fileSize"
  | "objectUrl"
  | "width"
  | "height"
  | "blurhash"
  | "pageCount"
  | "renderedPageCount"
  | "imageAnimated"
>;

interface TrayOptions {
  readonly attachments: ReadonlyArray<TrayFileSource>;
  readonly content: JSONContent;
  readonly voiceMemos?: ReadonlyArray<VoiceMemoSource> | undefined;
}

const UPLOAD_TYPES: ReadonlySet<string> = new Set(UPLOAD_NODE_TYPES);

const UNFINISHED_UPLOAD_PREFIX = "unfinished/";

const EMPTY_DOC: JSONContent = { type: "doc", content: [] };

const decodeContent = Schema.decodeUnknownOption(JsonContentSchema);

const decodedContent = new WeakMap<object, JSONContent>();

const decodeMessageContent = (content: unknown) =>
  Option.getOrElse(decodeContent(content), () => EMPTY_DOC);

export const messageContent = (content: unknown) => {
  if (!Predicate.isObject(content)) return decodeMessageContent(content);

  const cached = decodedContent.get(content);
  if (cached !== undefined) return cached;

  const decoded = decodeMessageContent(content);
  decodedContent.set(content, decoded);

  return decoded;
};

const uploadIdOf = (node: JSONContent) =>
  pipe(
    Option.fromNullable(node.attrs?.id),
    Option.filter(Predicate.isString),
    Option.filter(() => UPLOAD_TYPES.has(node.type ?? "")),
  );

const descendants = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], descendants),
];

export const uploadOrder = (content: JSONContent) =>
  Array.filterMap(descendants(content), uploadIdOf);

export const withoutUploads = (node: JSONContent): JSONContent =>
  node.content === undefined
    ? node
    : {
        ...node,
        content: Array.filterMap(node.content, (child) =>
          Option.isSome(uploadIdOf(child)) ? Option.none() : Option.some(withoutUploads(child)),
        ),
      };

export const contentText = (content: unknown) =>
  plainTextFromContent(withoutUploads(messageContent(content)));

const isBlankParagraph = (node: JSONContent) =>
  node.type === "paragraph" && String.isEmpty(plainTextFromContent(node));

export const isGifContent = (content: JSONContent) =>
  Array.match(
    Array.filter(content.content ?? [], (node) => !isBlankParagraph(node)),
    {
      onEmpty: () => false,
      onNonEmpty: ([only, ...rest]) =>
        rest.length === 0 && only.type === "image" && Option.isNone(uploadIdOf(only)),
    },
  );

export const attachmentView = (file: TrayFileSource): MessageAttachmentView => ({
  fileUploadId: file.id,
  fileName: file.fileName,
  mimeType: file.mimeType,
  fileSize: file.fileSize,
  downloadable: !file.objectUrl.startsWith(UNFINISHED_UPLOAD_PREFIX),
  width: file.width ?? undefined,
  height: file.height ?? undefined,
  blurhash: file.blurhash ?? undefined,
  pageCount: file.pageCount ?? undefined,
  renderedPageCount: file.renderedPageCount,
  animated: file.imageAnimated ?? undefined,
});

export const DOC_EXCERPT_MAX_LENGTH = 400;

export const uploadPreview = (content: JSONContent, fileUploadId: string) =>
  pipe(
    Array.findFirst(
      descendants(content),
      (node) => Option.getOrNull(uploadIdOf(node)) === fileUploadId,
    ),
    Option.flatMap((node) => Option.fromNullable(node.attrs?.preview)),
    Option.filter(Predicate.isString),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.map((preview) => preview.slice(0, DOC_EXCERPT_MAX_LENGTH)),
    Option.getOrNull,
  );

const trayItem = (file: TrayFileSource, content: JSONContent): AttachmentTrayItem => {
  const view = attachmentView(file);

  if (file.mimeType.startsWith("image/") || file.mimeType.startsWith("video/")) {
    return { kind: "media", view };
  }
  if (file.mimeType.startsWith("text/")) {
    return { kind: "doc", view, excerpt: uploadPreview(content, file.id) };
  }

  return { kind: "file", view };
};

const voiceTrayItem =
  (voiceMemos: ReadonlyArray<VoiceMemoSource> | undefined) =>
  (attrs: VoiceMemoAttrs): AttachmentTrayItem =>
    voiceMemos === undefined
      ? { kind: "voice", attrs }
      : {
          kind: "voice",
          attrs,
          memo: Option.getOrNull(
            Array.findFirst(voiceMemos, ({ fileUploadId }) => fileUploadId === attrs.id),
          ),
        };

export const trayItems = ({ attachments, content, voiceMemos }: TrayOptions) => {
  const order = uploadOrder(content);
  const memos = Array.dedupeWith(
    getVoiceMemoNodes(content),
    (first, second) => first.id === second.id,
  );
  const memoIds: ReadonlySet<string> = new Set(Array.map(memos, ({ id }) => id));
  const position = (file: TrayFileSource) =>
    Option.getOrElse(
      Array.findFirstIndex(order, (id) => id === file.id),
      () => order.length,
    );
  const files = Array.sort(
    Array.filter(attachments, ({ id }) => !memoIds.has(id)),
    Order.mapInput(Order.number, position),
  );

  return [
    ...Array.map(memos, voiceTrayItem(voiceMemos)),
    ...Array.map(files, (file) => trayItem(file, content)),
  ];
};
