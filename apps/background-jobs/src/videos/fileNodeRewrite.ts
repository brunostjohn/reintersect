import type { JSONContent } from "@tiptap/core";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Option, Schema } from "effect";

export interface VideoFileUpload {
  readonly id: string;
  readonly fileName: string;
  readonly fileSize: number;
  readonly mimeType: string;
}

const isUploadFileNode = (node: JSONContent, uploadId: string) =>
  node.type === "file" && node.attrs?.id === uploadId;

const videoNodeFor = (file: JSONContent, upload: VideoFileUpload): JSONContent => ({
  type: "video",
  attrs: {
    id: upload.id,
    title: Schema.decodeUnknownOption(Schema.NonEmptyString)(file.attrs?.title).pipe(
      Option.getOrElse(() => upload.fileName),
    ),
    size: upload.fileSize,
    type: upload.mimeType,
    durationMs: null,
    aspectRatio: null,
  },
});

const rewriteNode = (node: JSONContent, upload: VideoFileUpload): JSONContent => {
  if (isUploadFileNode(node, upload.id)) return videoNodeFor(node, upload);
  if (node.content === undefined) return node;

  return { ...node, content: Array.map(node.content, (child) => rewriteNode(child, upload)) };
};

export interface RewriteVideoFileNodesOptions {
  readonly document: JSONContent;
  readonly upload: VideoFileUpload;
}

export const rewriteVideoFileNodes = ({ document, upload }: RewriteVideoFileNodesOptions) =>
  Option.liftPredicate(document, (content) =>
    Array.some(getMatchingNodes(content, "file"), (node) => isUploadFileNode(node, upload.id)),
  ).pipe(Option.map((content) => rewriteNode(content, upload)));
