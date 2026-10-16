import type { ReintersectDocument } from "@reintersect/api";
import type { JSONContent } from "@tiptap/core";
import type { DocumentNodeOccurrence } from "./types";
import {
  AGENT_BLOCK,
  INTEGRATION_BLOCK,
  isCallQuoteNode,
  isPlaceholderContentNode,
  QUOTE_NODE_TYPE,
  tableLimitIssues,
} from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, HashMap, Option, ParseResult, pipe, Schema } from "effect";
import { collectDocumentNodes } from "./documentTraversal";
import { invalidDocument } from "./errors";

const UNSUPPORTED_NODE_MESSAGES = HashMap.make(
  ["poll", "Polls cannot be created through the API."],
  [INTEGRATION_BLOCK, "Insert integration blocks with the blocks API."],
  [AGENT_BLOCK, "Only Reintersect can add run and decision blocks."],
);

const PLACEHOLDER_MESSAGE = "Upload the file first, then reference its ID.";

const unsupportedMessage = (type: string) =>
  isPlaceholderContentNode(type)
    ? Option.some(PLACEHOLDER_MESSAGE)
    : HashMap.get(UNSUPPORTED_NODE_MESSAGES, type);

export const rejectUnsupportedNode = ({ node, path }: DocumentNodeOccurrence) =>
  Option.match(
    Option.flatMap(Schema.decodeUnknownOption(Schema.String)(node.type), unsupportedMessage),
    {
      onNone: () => Effect.void,
      onSome: (message) => Effect.fail(invalidDocument({ path, reason: "unsupported", message })),
    },
  );

const APP_UNSUPPORTED_NODE_MESSAGES = HashMap.make(
  ["file", "Apps cannot attach files yet."],
  ["image", "Apps cannot attach images yet."],
  ["video", "Apps cannot attach videos yet."],
  ["videoMoment", "Apps cannot add video moments yet."],
  [QUOTE_NODE_TYPE, "Apps cannot add quotes yet."],
);

export const rejectAppUnsupportedNode = ({ node, path }: DocumentNodeOccurrence) =>
  Option.match(
    Option.flatMap(Schema.decodeUnknownOption(Schema.String)(node.type), (type) =>
      HashMap.get(APP_UNSUPPORTED_NODE_MESSAGES, type),
    ),
    {
      onNone: () => Effect.void,
      onSome: (message) => Effect.fail(invalidDocument({ path, reason: "unsupported", message })),
    },
  );

export const inspectTable = ({ node, path }: DocumentNodeOccurrence) =>
  Option.match(Array.head(tableLimitIssues(node as JSONContent)), {
    onNone: () => Effect.void,
    onSome: (message) =>
      Effect.fail(invalidDocument({ path, reason: "invalid-structure", message })),
  });

const isTextlessQuote = ({ node }: DocumentNodeOccurrence) =>
  node.type === QUOTE_NODE_TYPE && !isCallQuoteNode(node as JSONContent);

export const missingContent = (content: ReintersectDocument) =>
  Option.match(Array.findFirst(collectDocumentNodes(content, ["content"]), isTextlessQuote), {
    onNone: () => invalidDocument({ path: ["content"], reason: "empty" }),
    onSome: ({ path }) =>
      invalidDocument({
        path,
        reason: "invalid-structure",
        message: "A quote needs text alongside it.",
      }),
  });

const isPathPart = (part: PropertyKey): part is string | number =>
  typeof part === "string" || typeof part === "number";

const issueError = ({ path, message }: ParseResult.ArrayFormatterIssue) => {
  const nodePath = Array.filter(path, isPathPart);

  if (!Array.isNonEmptyReadonlyArray(nodePath)) {
    return invalidDocument({
      path: ["content"],
      reason: "invalid-structure",
      message: "The document structure is invalid.",
    });
  }

  return Array.lastNonEmpty(nodePath) === "attrs"
    ? invalidDocument({
        path: ["content", ...nodePath],
        reason: "invalid-attributes",
        message: "The node attributes are invalid.",
      })
    : invalidDocument({ path: ["content", ...nodePath], reason: "invalid-structure", message });
};

export const validateReplyDocument = (document: ReintersectDocument) =>
  validateTiptapDocument({ type: "comments", document }).pipe(
    Effect.asVoid,
    Effect.catchTag("ParseError", (error) =>
      pipe(
        ParseResult.ArrayFormatter.formatErrorSync(error),
        Array.head,
        Option.match({
          onNone: () =>
            Effect.fail(invalidDocument({ path: ["content"], reason: "invalid-structure" })),
          onSome: (issue) => Effect.fail(issueError(issue)),
        }),
      ),
    ),
  );
