import type {
  BlockUiDocument,
  BlockUiMark,
  BlockUiNode,
  BlockUiPath,
  BlockUiValidationOptions,
} from "./types.ts";
import {
  Array,
  Either,
  HashMap,
  HashSet,
  Match,
  Option,
  type ParseResult,
  Record,
  Schema,
} from "effect";
import {
  BLOCK_UI_ATTRS_SCHEMAS,
  BLOCK_UI_MARK_ATTRS_SCHEMAS,
  BLOCK_UI_REUSED_ATTRS_SCHEMAS,
  BLOCK_UI_STORED_ATTRS_SCHEMAS,
} from "./attrs";
import { acceptsAudience } from "./audience.ts";
import { blockUiDisplayName, blockUiSentenceName } from "./displayNames.ts";
import { type BlockUiIssue, parseIssues } from "./errors.ts";
import {
  BLOCK_UI_AUDIENCE_SLOT,
  BLOCK_UI_ROOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
} from "./names.ts";

type AttrsDecoder = (attrs: unknown) => Either.Either<unknown, ParseResult.ParseError>;

const strictDecoder = ([name, schema]: readonly [string, Schema.Schema.AnyNoContext]) =>
  [name, Schema.decodeUnknownEither(schema, { onExcessProperty: "error" })] as const;

const nodeAttrsDecoders = (schemas: Record.ReadonlyRecord<string, Schema.Schema.AnyNoContext>) =>
  HashMap.fromIterable<string, AttrsDecoder>([
    ...Array.map(Record.toEntries(schemas), strictDecoder),
    ...Array.map(Record.toEntries(BLOCK_UI_REUSED_ATTRS_SCHEMAS), strictDecoder),
  ]);

const APP_NODE_ATTRS_DECODERS = nodeAttrsDecoders(BLOCK_UI_ATTRS_SCHEMAS);
const STORED_NODE_ATTRS_DECODERS = nodeAttrsDecoders(BLOCK_UI_STORED_ATTRS_SCHEMAS);

const MARK_ATTRS_DECODERS = HashMap.fromIterable<string, AttrsDecoder>(
  Array.map(Record.toEntries(BLOCK_UI_MARK_ATTRS_SCHEMAS), strictDecoder),
);

const RESERVED_NODES = HashSet.make(
  BLOCK_UI_ROOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
);

interface ValidationMode {
  readonly reserved: HashSet.HashSet<string>;
  readonly decoders: HashMap.HashMap<string, AttrsDecoder>;
}

const validationMode = ({ stored = false }: BlockUiValidationOptions): ValidationMode =>
  stored
    ? { reserved: RESERVED_NODES, decoders: STORED_NODE_ATTRS_DECODERS }
    : {
        reserved: HashSet.add(RESERVED_NODES, BLOCK_UI_AUDIENCE_SLOT),
        decoders: APP_NODE_ATTRS_DECODERS,
      };

const issue = (reason: BlockUiIssue["reason"], path: BlockUiPath, message: string) => [
  { reason, path, message },
];

const attrsIssues = (decode: AttrsDecoder, attrs: unknown, path: BlockUiPath) =>
  Either.match(decode(attrs ?? {}), {
    onLeft: (error) => parseIssues({ reason: "invalidAttrs", path: [...path, "attrs"], error }),
    onRight: () => [],
  });

const markIssues = (marks: ReadonlyArray<BlockUiMark>, path: BlockUiPath) =>
  Array.flatMap(marks, (mark, index) =>
    Option.match(HashMap.get(MARK_ATTRS_DECODERS, mark.type), {
      onNone: () => issue("unknownMark", [...path, "marks", index], `Unknown mark ${mark.type}`),
      onSome: (decode) => attrsIssues(decode, mark.attrs, [...path, "marks", index]),
    }),
  );

const textNodeIssues = (node: BlockUiNode, path: BlockUiPath) => [
  ...(node.text === undefined || node.text.length === 0
    ? issue("malformed", path, "Text can't be empty")
    : []),
  ...(node.attrs === undefined && node.content === undefined
    ? []
    : issue("malformed", path, "Text can't have attrs or content")),
];

interface NodeIssuesOptions {
  readonly node: BlockUiNode;
  readonly path: BlockUiPath;
  readonly parent: string;
  readonly host: Option.Option<string>;
  readonly mode: ValidationMode;
}

const misplacedAudienceMessage = (type: string, host: Option.Option<string>) =>
  Option.match(host, {
    onNone: () =>
      `${blockUiSentenceName(type)} can't carry an audience; set it on a flow element instead`,
    onSome: (enclosing) =>
      `${blockUiSentenceName(type)} can't carry an audience here; move it onto the enclosing ${blockUiDisplayName(enclosing)}`,
  });

const decodedAttrsIssues = (
  decode: AttrsDecoder,
  { node, path, parent, host }: NodeIssuesOptions,
) =>
  node.attrs?.audience === undefined || acceptsAudience(node.type, parent)
    ? attrsIssues(decode, node.attrs, path)
    : [
        ...issue(
          "invalidAttrs",
          [...path, "attrs", "audience"],
          misplacedAudienceMessage(node.type, host),
        ),
        ...attrsIssues(decode, Record.remove(node.attrs ?? {}, "audience"), path),
      ];

const ownIssues = (options: NodeIssuesOptions) => {
  const { node, path, mode } = options;

  return Match.value(node).pipe(
    Match.when({ type: "text" }, () => textNodeIssues(node, path)),
    Match.when({ text: Match.string }, () =>
      issue("malformed", path, "Only text nodes carry text"),
    ),
    Match.when({ type: (type: string) => HashSet.has(mode.reserved, type) }, ({ type }) =>
      issue("invalidContent", path, `${blockUiSentenceName(type)} is reserved for Reintersect`),
    ),
    Match.orElse(({ type }) =>
      Option.match(HashMap.get(mode.decoders, type), {
        onNone: () => issue("unknownNode", path, `Unknown node ${type}`),
        onSome: (decode) => decodedAttrsIssues(decode, options),
      }),
    ),
  );
};

const nodeIssues = (options: NodeIssuesOptions): ReadonlyArray<BlockUiIssue> => {
  const { node, path, parent, host, mode } = options;
  const childHost = acceptsAudience(node.type, parent) ? Option.some(node.type) : host;

  return [
    ...ownIssues(options),
    ...markIssues(node.marks ?? [], path),
    ...Array.flatMap(node.content ?? [], (child, index) =>
      nodeIssues({
        node: child,
        path: [...path, "content", index],
        parent: node.type,
        host: childHost,
        mode,
      }),
    ),
  ];
};

export const blockUiNodeIssues = (
  document: BlockUiDocument,
  options: BlockUiValidationOptions = {},
) => {
  const mode = validationMode(options);

  return Array.flatMap(document.content, (child, index) =>
    nodeIssues({
      node: child,
      path: ["content", index],
      parent: BLOCK_UI_ROOT,
      host: Option.none(),
      mode,
    }),
  );
};
