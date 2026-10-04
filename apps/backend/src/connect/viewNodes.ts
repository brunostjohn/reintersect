import { parseEmbedUrl, parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import {
  customEmojiAttrsOption,
  decodeQuoteAttrs,
  ExternalReferenceAttrsSchema,
  mentionAttrsOption,
  VideoMomentAttrsSchema,
} from "@reintersect/tiptap/isomorphic";
import { Array, Either, HashMap, Option, Predicate, pipe, Schema } from "effect";
import { collectDocumentNodes, isRecord } from "#public/documentTraversal";
import { referencedFileIds } from "./viewFiles";

const REFERENCE_NODE_TYPES: ReadonlyArray<unknown> = ["externalReference", "referenceBlock"];

const documentNodes = (documents: ReadonlyArray<unknown>) =>
  Array.flatMap(documents, (document) =>
    Array.map(collectDocumentNodes(document), ({ node }) => node),
  );

const nodesOfType = (nodes: ReturnType<typeof documentNodes>, type: string) =>
  Array.filter(nodes, (node) => node.type === type);

const referenceAttrsIn = (nodes: ReturnType<typeof documentNodes>) =>
  Array.filterMap(
    Array.filter(nodes, (node) => Array.contains(REFERENCE_NODE_TYPES, node.type)),
    (node) => Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs),
  );

export const webLinksOf = (document: unknown) =>
  Array.filterMap(referenceAttrsIn(documentNodes([document])), (attrs) =>
    pipe(
      Option.liftPredicate(attrs, ({ provider }) => provider === "web"),
      Option.flatMap(({ url }) => Option.fromNullable(parseWebReferenceUrl(url))),
      Option.map(({ identifier }) => ({ attrs, externalRef: webRef(identifier) })),
    ),
  );

export const screenStudioShareIdsOf = (document: unknown) =>
  Array.dedupe(
    Array.filterMap(webLinksOf(document), ({ attrs }) =>
      Option.flatMap(parseEmbedUrl(attrs.url), (target) =>
        target._tag === "screenStudio" ? Option.some(target.id) : Option.none(),
      ),
    ),
  );

const stringAttr = (attrs: unknown, name: string) =>
  Option.liftPredicate(attrs, isRecord).pipe(
    Option.map((record) => record[name]),
    Option.filter(Predicate.isString),
  );

export const customEmojiIdsOf = (documents: ReadonlyArray<unknown>) =>
  Array.dedupe(
    Array.filterMap(nodesOfType(documentNodes(documents), "customEmoji"), (node) =>
      Option.map(customEmojiAttrsOption(node.attrs), ({ id }) => id),
    ),
  );

export const collectViewNodes = (documents: ReadonlyArray<unknown>) => {
  const nodes = documentNodes(documents);

  return {
    fileIds: Array.dedupe(Array.flatMap(documents, referencedFileIds)),
    filePreviews: HashMap.fromIterable(
      Array.filterMap(nodesOfType(nodes, "file"), (node) =>
        Option.all([stringAttr(node.attrs, "id"), stringAttr(node.attrs, "preview")]),
      ),
    ),
    videoMomentIds: Array.dedupe(
      Array.filterMap(nodesOfType(nodes, "videoMoment"), (node) =>
        Option.map(
          Schema.decodeUnknownOption(VideoMomentAttrsSchema)(node.attrs),
          ({ assetId }) => assetId,
        ),
      ),
    ),
    mentions: Array.filterMap(nodesOfType(nodes, "mention"), (node) =>
      mentionAttrsOption(node.attrs),
    ),
    quotes: Array.filterMap(nodesOfType(nodes, "quote"), (node) =>
      Option.map(Either.getRight(decodeQuoteAttrs(node.attrs)), ({ source }) => source),
    ),
    references: referenceAttrsIn(nodes),
    customEmojiIds: customEmojiIdsOf(documents),
  };
};

export type ViewNodes = ReturnType<typeof collectViewNodes>;
