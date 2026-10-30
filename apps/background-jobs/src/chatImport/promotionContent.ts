import type { Prisma } from "@reintersect/database";
import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { ChatImportProvider } from "#chatImport/types";
import { m } from "@reintersect/copy/messages";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Option, Order, pipe, String } from "effect";
import { PROMOTED_TITLE_MAX_LENGTH } from "#chatImport/constants";

export interface PromotionMessage {
  readonly id: string;
  readonly provider: ChatImportProvider;
  readonly content: JSONContent | null;
  readonly plainText: string;
  readonly createdAt: Date;
}

export interface PromotionFile {
  readonly messageId: string;
  readonly position: number;
  readonly name: string;
  readonly mimetype: string;
  readonly sizeBytes: number;
  readonly permalink: string | null;
  readonly status: Prisma.ChatArchiveMessageFileModel["status"];
  readonly fileUploadId: string | null;
}

export interface PromotedReplyDocument {
  readonly messageId: string;
  readonly content: JSONContent;
}

export interface ThreadDocuments {
  readonly title: JSONContent;
  readonly content: JSONContent;
  readonly replies: ReadonlyArray<PromotedReplyDocument>;
}

export interface SlackFileNodeSource {
  readonly fileUploadId: string;
  readonly name: string;
  readonly mimetype: string;
  readonly sizeBytes: number;
}

const INLINE_IMAGE_MIMETYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

const ELLIPSIS = "…";

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

const WORDS = new Intl.Segmenter("en", { granularity: "word" });

const THREAD_DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

const collapseWhitespace = (text: string) => text.replace(/\s+/g, " ").trim();

const truncateAtWord = (text: string) => {
  const limit = PROMOTED_TITLE_MAX_LENGTH - ELLIPSIS.length;
  const cut = pipe(
    Array.fromIterable(WORDS.segment(text)),
    Array.map(({ index, segment }) => index + segment.length),
    Array.filter((end) => end <= limit),
    Array.last,
    Option.getOrElse(() => limit),
  );
  const head = text.slice(0, cut).trimEnd();

  return `${String.isNonEmpty(head) ? head : text.slice(0, limit)}${ELLIPSIS}`;
};

const fittedTitle = (text: string) =>
  text.length > PROMOTED_TITLE_MAX_LENGTH ? truncateAtWord(text) : text;

const fallbackTitleText = ({ provider, createdAt }: PromotionMessage) =>
  m.chat_import_promoted_thread_title_fallback({
    provider,
    date: THREAD_DATE.format(createdAt),
  });

export const promotedTitleText = (message: PromotionMessage) =>
  pipe(
    Array.fromIterable(SENTENCES.segment(message.plainText)),
    Array.map(({ segment }) => collapseWhitespace(segment)),
    Array.findFirst(String.isNonEmpty),
    Option.map(fittedTitle),
    Option.getOrElse(() => fallbackTitleText(message)),
  );

export const slackFileNode = ({
  fileUploadId,
  name,
  mimetype,
  sizeBytes,
}: SlackFileNodeSource): JSONContent =>
  Array.contains(INLINE_IMAGE_MIMETYPES, mimetype)
    ? { type: "image", attrs: { id: fileUploadId, src: fileUploadId, title: name, alt: name } }
    : { type: "file", attrs: { id: fileUploadId, title: name, type: mimetype, size: sizeBytes } };

const slackFileLinkNode = (name: string, permalink: string) =>
  paragraphNode([textNode(name, [{ type: "link", attrs: { href: permalink } }])]);

const fileSectionNode = (file: PromotionFile) =>
  file.status === "uploaded" && file.fileUploadId !== null
    ? Option.some(slackFileNode({ ...file, fileUploadId: file.fileUploadId }))
    : Option.map(Option.fromNullable(file.permalink), (permalink) =>
        slackFileLinkNode(file.name, permalink),
      );

const byPosition = Order.mapInput(Order.number, ({ position }: PromotionFile) => position);

const fileSection = (messageId: string, files: ReadonlyArray<PromotionFile>) =>
  pipe(
    Array.filter(files, (file) => file.messageId === messageId),
    Array.sort(byPosition),
    Array.filterMap(fileSectionNode),
  );

const plainParagraphs = (plainText: string) =>
  pipe(plainText.split(/\n+/), Array.map(String.trim), Array.filter(String.isNonEmpty));

const validDocument = (type: TiptapContentType, document: JSONContent) =>
  validateTiptapDocument({ type, document });

export interface DocumentWithFilesOptions {
  readonly type: "posts" | "comments" | "messages";
  readonly content: JSONContent | null;
  readonly plainText: string;
  readonly section: ReadonlyArray<JSONContent>;
}

export const documentWithFiles = ({
  type,
  content,
  plainText,
  section,
}: DocumentWithFilesOptions) => {
  const plain = validDocument(
    type,
    documentNode([...(textDocument(plainParagraphs(plainText)).content ?? []), ...section]),
  );

  return pipe(
    Option.fromNullable(content?.content),
    Option.filter((body) => Array.isNonEmptyReadonlyArray(body)),
    Option.match({
      onNone: () => plain,
      onSome: (body) =>
        validDocument(type, documentNode([...body, ...section])).pipe(Effect.orElse(() => plain)),
    }),
    Effect.option,
  );
};

interface MessageDocumentOptions {
  readonly type: "posts" | "comments";
  readonly message: PromotionMessage;
  readonly files: ReadonlyArray<PromotionFile>;
}

export const messageDocument = ({ type, message, files }: MessageDocumentOptions) =>
  documentWithFiles({
    type,
    content: message.content,
    plainText: message.plainText,
    section: fileSection(message.id, files),
  });

export const validTitleDocument = (text: string) => validDocument("title", textDocument(text));

const titleDocument = (parent: PromotionMessage, threadTitle: Option.Option<string>) => {
  const text = pipe(
    threadTitle,
    Option.map(collapseWhitespace),
    Option.filter(String.isNonEmpty),
    Option.match({ onNone: () => promotedTitleText(parent), onSome: fittedTitle }),
  );

  return validTitleDocument(text).pipe(
    Effect.orElse(() => validTitleDocument(fallbackTitleText(parent))),
    Effect.option,
  );
};

interface BuildThreadDocumentsOptions {
  readonly parent: PromotionMessage;
  readonly threadTitle: Option.Option<string>;
  readonly replies: ReadonlyArray<PromotionMessage>;
  readonly files: ReadonlyArray<PromotionFile>;
}

export const buildThreadDocuments = Effect.fn("chatImport.buildThreadDocuments")(function* ({
  parent,
  threadTitle,
  replies,
  files,
}: BuildThreadDocumentsOptions) {
  const title = yield* titleDocument(parent, threadTitle);
  const content = yield* messageDocument({ type: "posts", message: parent, files });
  const replyDocuments = yield* Effect.forEach(replies, (message) =>
    messageDocument({ type: "comments", message, files }).pipe(
      Effect.map(Option.map((document) => ({ messageId: message.id, content: document }))),
    ),
  );

  return Option.all({ title, content }).pipe(
    Option.map(
      (documents): ThreadDocuments => ({
        ...documents,
        replies: Array.getSomes(replyDocuments),
      }),
    ),
  );
});

interface ReplaceSlackFileLinkOptions {
  readonly permalink: string;
  readonly node: JSONContent;
}

const isSlackFileLink = (permalink: string) => (node: JSONContent) =>
  node.type === "paragraph" &&
  node.content?.length === 1 &&
  node.content[0]?.type === "text" &&
  Array.some(
    node.content[0].marks ?? [],
    (mark) => mark.type === "link" && mark.attrs?.href === permalink,
  );

export const replaceSlackFileLink = (
  content: JSONContent,
  { permalink, node }: ReplaceSlackFileLinkOptions,
) =>
  pipe(
    Array.findFirstIndex(content.content ?? [], isSlackFileLink(permalink)),
    Option.match({
      onNone: () => content,
      onSome: (index): JSONContent => ({
        ...content,
        content: Array.replace(content.content ?? [], index, node),
      }),
    }),
  );
