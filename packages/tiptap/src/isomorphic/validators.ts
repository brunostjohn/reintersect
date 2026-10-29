import { getSchema, type JSONContent } from "@tiptap/core";
import { Node, type Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { Array, Effect, Either, HashMap, Option, ParseResult, Schema } from "effect";
import { AGENT_BLOCK, decodeAgentBlockAttrs } from "#isomorphic/agentBlock/attrs.ts";
import { decodeCustomEmojiAttrs } from "#isomorphic/customEmoji/attrs.ts";
import { ExternalReferenceAttrsSchema } from "#isomorphic/externalReference/attrs.ts";
import {
  decodeIntegrationBlockAttrs,
  INTEGRATION_BLOCK,
} from "#isomorphic/integrationBlock/attrs.ts";
import { decodeMentionAttrs } from "#isomorphic/mention/attrs.ts";
import { hasIncompletePoll, PublishedPollAttrsSchema } from "#isomorphic/poll/index.ts";
import { decodeProvenanceAttrs } from "#isomorphic/provenance/attrs.ts";
import { decodeQuoteAttrs } from "#isomorphic/quote/attrs.ts";
import { hasQuotedMediaNodes } from "#isomorphic/quote/content.ts";
import {
  GateMarkAttrsSchema,
  HiddenAnchorAttrsSchema,
  MessageRunAttrsSchema,
  PrivateSectionAttrsSchema,
  STORY_GATE_MARK,
  STORY_NODE,
  StoryAgentPromptAttrsSchema,
  StoryChartAttrsSchema,
  StoryLiveAttrsSchema,
  StoryRegionAttrsSchema,
  StoryTitleAttrsSchema,
} from "#isomorphic/story/attrs.ts";
import { decodeTableCellAttrs, tableShapeIssues } from "#isomorphic/table/index.ts";
import { VideoAttrsSchema, VideoMomentAttrsSchema } from "#isomorphic/video/attrs.ts";
import { VOICE_MEMO, VoiceMemoAttrsSchema } from "#isomorphic/voiceMemo/attrs.ts";
import { getContentStatus, hasNode } from "./contentHelpers";
import { type TiptapContentType, TiptapContentTypeSchema } from "./contentTypes";
import { getBaseExtensions } from "./extensions";

const tiptapSchemas = new Map<TiptapContentType, ProseMirrorSchema>();

const tiptapSchemaFor = (type: TiptapContentType) => {
  const built = tiptapSchemas.get(type) ?? getSchema(getBaseExtensions({ type }));

  tiptapSchemas.set(type, built);

  return built;
};

const decodeExternalReferenceAttrs = Schema.decodeUnknownEither(ExternalReferenceAttrsSchema);

type AttrsDecoder = (attrs: unknown) => Either.Either<unknown, ParseResult.ParseError>;

const decodeHiddenAnchorAttrs = Schema.decodeUnknownEither(HiddenAnchorAttrsSchema);

const NODE_ATTRS_DECODERS = HashMap.fromIterable<string, AttrsDecoder>([
  ["mention", decodeMentionAttrs],
  ["externalReference", decodeExternalReferenceAttrs],
  ["referenceBlock", decodeExternalReferenceAttrs],
  [AGENT_BLOCK, decodeAgentBlockAttrs],
  [INTEGRATION_BLOCK, decodeIntegrationBlockAttrs],
  ["poll", Schema.decodeUnknownEither(PublishedPollAttrsSchema)],
  ["customEmoji", decodeCustomEmojiAttrs],
  ["video", Schema.decodeUnknownEither(VideoAttrsSchema)],
  ["videoMoment", Schema.decodeUnknownEither(VideoMomentAttrsSchema)],
  [VOICE_MEMO, Schema.decodeUnknownEither(VoiceMemoAttrsSchema)],
  ["tableHeader", decodeTableCellAttrs],
  ["tableCell", decodeTableCellAttrs],
  [STORY_NODE.title, Schema.decodeUnknownEither(StoryTitleAttrsSchema)],
  [STORY_NODE.region, Schema.decodeUnknownEither(StoryRegionAttrsSchema)],
  [STORY_NODE.privateSection, Schema.decodeUnknownEither(PrivateSectionAttrsSchema)],
  [STORY_NODE.hiddenBlock, decodeHiddenAnchorAttrs],
  [STORY_NODE.hiddenInline, decodeHiddenAnchorAttrs],
  [STORY_NODE.agentPrompt, Schema.decodeUnknownEither(StoryAgentPromptAttrsSchema)],
  [STORY_NODE.live, Schema.decodeUnknownEither(StoryLiveAttrsSchema)],
  [STORY_NODE.messageRun, Schema.decodeUnknownEither(MessageRunAttrsSchema)],
  [STORY_NODE.chart, Schema.decodeUnknownEither(StoryChartAttrsSchema)],
]);

const MARK_ATTRS_DECODERS = HashMap.fromIterable<string, AttrsDecoder>([
  ["provenance", decodeProvenanceAttrs],
  [STORY_GATE_MARK, Schema.decodeUnknownEither(GateMarkAttrsSchema)],
]);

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
    Option.match(HashMap.get(MARK_ATTRS_DECODERS, mark.type), {
      onNone: (): readonly Schema.FilterIssue[] => [],
      onSome: (decode) => attrsIssues(decode(mark.attrs), [...path, "marks", index, "attrs"]),
    }),
  );

const quoteIssues = (
  node: JSONContent,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] =>
  node.type === "quote"
    ? [
        ...attrsIssues(decodeQuoteAttrs(node.attrs), [...path, "attrs"]),
        ...(hasNode(node, "quote") ? [{ path, message: "Quotes cannot be nested" }] : []),
        ...(hasNode(node, "poll") ? [{ path, message: "Quotes cannot contain live polls" }] : []),
        ...(hasNode(node, INTEGRATION_BLOCK)
          ? [{ path, message: "Quotes cannot contain integration blocks" }]
          : []),
        ...(hasQuotedMediaNodes(node)
          ? [{ path, message: "Quotes cannot contain files or images" }]
          : []),
        ...(hasNode(node, "table") ? [{ path, message: "Quotes cannot contain tables" }] : []),
      ]
    : [];

const tableIssues = (
  node: JSONContent,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] =>
  node.type === "table" ? Array.map(tableShapeIssues(node), (message) => ({ path, message })) : [];

const knownNodeIssues = (
  node: JSONContent,
  path: ReadonlyArray<PropertyKey>,
): readonly Schema.FilterIssue[] => {
  const ownIssues = Option.match(HashMap.get(NODE_ATTRS_DECODERS, node.type ?? ""), {
    onNone: (): readonly Schema.FilterIssue[] => [],
    onSome: (decode) => attrsIssues(decode(node.attrs), [...path, "attrs"]),
  });
  const childIssues = Array.flatMap(node.content ?? [], (child, index) =>
    knownNodeIssues(child, [...path, "content", index]),
  );

  return [
    ...ownIssues,
    ...quoteIssues(node, path),
    ...tableIssues(node, path),
    ...knownMarkIssues(node, path),
    ...childIssues,
  ];
};

const TiptapJsonContentSchema: Schema.Schema<JSONContent> = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
});

const contentShapeIssue = (content: JSONContent) => {
  if (getContentStatus(content).hasPlaceholder) return "Content has placeholder nodes";
  if (hasIncompletePoll(content)) return "Content has incomplete polls";
  return true;
};

const contentStatusIssue = (content: JSONContent) =>
  getContentStatus(content).isEmpty ? "Content is empty" : contentShapeIssue(content);

export const TiptapContentSchema = TiptapJsonContentSchema.pipe(Schema.filter(contentStatusIssue));

export const TiptapPossiblyEmptyContentSchema = TiptapJsonContentSchema.pipe(
  Schema.filter(contentShapeIssue),
);

const extensionDocumentIssues = (type: TiptapContentType, document: JSONContent) => {
  const tiptapSchema = tiptapSchemaFor(type);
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
    content.type === "poll" ||
    content.type === INTEGRATION_BLOCK ||
    hasNode(content, ["mention", "externalReference", "referenceBlock", "poll", INTEGRATION_BLOCK])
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
