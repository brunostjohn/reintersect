import { getSchema, type JSONContent } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import { Array, Effect, Either, HashMap, ParseResult, Schema } from "effect";
import { decodeCustomEmojiAttrs } from "#isomorphic/customEmoji/attrs.ts";
import { ExternalReferenceAttrsSchema } from "#isomorphic/externalReference/attrs.ts";
import { decodeMentionAttrs } from "#isomorphic/mention/attrs.ts";
import { decodeProvenanceAttrs } from "#isomorphic/provenance/attrs.ts";
import { decodeQuoteAttrs } from "#isomorphic/quote/attrs.ts";
import { hasQuotedMediaNodes } from "#isomorphic/quote/content.ts";
import { getContentStatus, hasNode } from "./contentHelpers";
import { type TiptapContentType, TiptapContentTypeSchema } from "./contentTypes";
import { getBaseExtensions } from "./extensions";

const TIPTAP_SCHEMAS = HashMap.fromIterable(
  Array.map(
    TiptapContentTypeSchema.literals,
    (type) => [type, getSchema(getBaseExtensions({ type }))] as const,
  ),
);

const attrsIssues = (
  decoded: Either.Either<unknown, ParseResult.ParseError>,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] =>
  Either.match(decoded, {
    onLeft: (error) => [{ path, message: ParseResult.TreeFormatter.formatErrorSync(error) }],
    onRight: () => [],
  });

const knownMarkIssues = (
  node: JSONContent,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] =>
  Array.flatMap(node.marks ?? [], (mark, index) =>
    mark.type === "provenance"
      ? attrsIssues(decodeProvenanceAttrs(mark.attrs), [...path, "marks", index, "attrs"])
      : [],
  );

const quoteIssues = (
  node: JSONContent,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] =>
  node.type === "quote"
    ? [
        ...attrsIssues(decodeQuoteAttrs(node.attrs), [...path, "attrs"]),
        ...(hasNode(node, "quote") ? [{ path, message: "Quotes cannot be nested" }] : []),
        ...(hasQuotedMediaNodes(node)
          ? [{ path, message: "Quotes cannot contain files or images" }]
          : []),
      ]
    : [];

const knownNodeIssues = (
  node: JSONContent,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] => {
  const ownIssues =
    node.type !== "mention" ? [] : attrsIssues(decodeMentionAttrs(node.attrs), [...path, "attrs"]);
  const childIssues = Array.flatMap(node.content ?? [], (child, index) =>
    knownNodeIssues(child, [...path, "content", index]),
  );

  const referenceIssues =
    node.type === "externalReference"
      ? attrsIssues(Schema.decodeUnknownEither(ExternalReferenceAttrsSchema)(node.attrs), [
          ...path,
          "attrs",
        ])
      : [];
  const customEmojiIssues =
    node.type === "customEmoji"
      ? attrsIssues(decodeCustomEmojiAttrs(node.attrs), [...path, "attrs"])
      : [];

  return [
    ...ownIssues,
    ...referenceIssues,
    ...customEmojiIssues,
    ...quoteIssues(node, path),
    ...knownMarkIssues(node, path),
    ...childIssues,
  ];
};

const TiptapJsonContentSchema: Schema.Schema<JSONContent> = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
});

const contentStatusIssue = (content: JSONContent) => {
  const { isEmpty, hasPlaceholder } = getContentStatus(content);
  if (isEmpty) return "Content is empty";
  if (hasPlaceholder) return "Content has placeholder nodes";
  return true;
};

export const TiptapContentSchema = TiptapJsonContentSchema.pipe(Schema.filter(contentStatusIssue));

const extensionDocumentIssues = (type: TiptapContentType, document: JSONContent) => {
  const tiptapSchema = HashMap.unsafeGet(TIPTAP_SCHEMAS, type);
  const parsed = Either.try(() => {
    const node = Node.fromJSON(tiptapSchema, document);

    node.check();
    return node;
  });

  return Either.match(parsed, {
    onLeft: (error): readonly Schema.FilterIssue[] => [{ path: [], message: String(error) }],
    onRight: (node) => [
      ...(node.type === tiptapSchema.topNodeType
        ? []
        : [{ path: [], message: `Expected ${tiptapSchema.topNodeType.name} root node` }]),
      ...knownNodeIssues(document, []),
    ],
  });
};

export const TiptapDocumentValidationSchema = Schema.Struct({
  type: TiptapContentTypeSchema,
  document: TiptapJsonContentSchema,
}).pipe(
  Schema.filter(({ type, document }) => {
    const issues = extensionDocumentIssues(type, document);

    return issues.length === 0 ? undefined : issues;
  }),
  Schema.filter(({ document }) => contentStatusIssue(document)),
);

export const validateTiptapDocument = Effect.fn("tiptap.validateDocument")((input: unknown) =>
  Schema.decodeUnknown(TiptapDocumentValidationSchema)(input).pipe(
    Effect.map(({ document }) => document),
  ),
);

export const TiptapTitleSchema: Schema.Schema<JSONContent> = TiptapContentSchema.pipe(
  Schema.filter((content) =>
    hasNode(content, ["mention", "externalReference"])
      ? "Mentions are not allowed in post titles"
      : true,
  ),
);

export const JsonContentSchema: Schema.Schema<JSONContent> = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
});

export const TiptapDraftSchema = JsonContentSchema.pipe(
  Schema.filter((content) =>
    getContentStatus(content).hasPlaceholder ? "Content has placeholder nodes" : true,
  ),
);
