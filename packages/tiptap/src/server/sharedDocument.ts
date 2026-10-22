import type { JSONContent } from "@tiptap/core";
import type { MentionAttrs } from "#isomorphic/index.ts";
import type { SharedDocumentScope, ViewerDocumentScope } from "./types.ts";
import { Array, Either, HashMap, HashSet, Match, Option, pipe, Record, Schema } from "effect";
import {
  bulletListNode,
  decodeIntegrationBlockAttrs,
  documentNode,
  INTEGRATION_BLOCK,
  integrationBlockLines,
  mentionAttrsOption,
  PollAttrsSchema,
  paragraphNode,
  QuoteConversationSourceSchema,
  textNode,
  textParagraphNode,
} from "#isomorphic/index.ts";
import { keptNode, labelText, linkText, NEUTRAL_LABELS, nonEmptyLabel } from "./sharedNodes.ts";
import { quotedCallId, quoteSource, sanitizeQuote } from "./sharedQuotes.ts";
import {
  embedReferenceBlock,
  externalReferenceChip,
  publicTarget,
  referenceInline,
  reintersectReferenceId,
  viewerReference,
} from "./sharedReferences.ts";

const TABLE_CELL_ATTRS: ReadonlyArray<string> = ["colspan", "rowspan", "colwidth", "align"];

interface DeliveryOptions {
  readonly keepNodes: false;
  readonly keepExternalReferences: boolean;
  readonly scope: SharedDocumentScope;
}

interface ViewerOptions {
  readonly keepNodes: true;
  readonly scope: ViewerDocumentScope;
}

type SanitizeOptions = DeliveryOptions | ViewerOptions;

const referencedId = (node: JSONContent) =>
  Match.value(node.type).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when("mention", () =>
      pipe(
        mentionAttrsOption(node.attrs),
        Option.filter((attrs) => attrs.itemType === "post"),
        Option.map(({ id }) => id),
      ),
    ),
    Match.when("quote", () =>
      pipe(
        quoteSource(node),
        Option.filter(Schema.is(QuoteConversationSourceSchema)),
        Option.map(({ id }) => id),
      ),
    ),
    Match.orElse(() => reintersectReferenceId(node, "post")),
  );

const quotedVideoId = (node: JSONContent) =>
  pipe(
    quoteSource(node),
    Option.filter(({ kind }) => kind === "video"),
    Option.map(({ id }) => id),
  );

const referencedCallId = (node: JSONContent) =>
  pipe(
    quoteSource(node),
    Option.flatMap(quotedCallId),
    Option.orElse(() => reintersectReferenceId(node, "call")),
  );

const documentNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], documentNodes),
];

export const referencedConversationIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(Array.filterMap(Array.flatMap(documents, documentNodes), referencedId));

export const quotedVideoIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(Array.filterMap(Array.flatMap(documents, documentNodes), quotedVideoId));

export const referencedCallIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(Array.filterMap(Array.flatMap(documents, documentNodes), referencedCallId));

export const referencedDecisionIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(
    Array.filterMap(Array.flatMap(documents, documentNodes), (node) =>
      reintersectReferenceId(node, "decision"),
    ),
  );

const referencedAgentId = (node: JSONContent) =>
  Option.orElse(
    pipe(
      Option.liftPredicate(node, ({ type }) => type === "mention"),
      Option.flatMap(({ attrs }) => mentionAttrsOption(attrs)),
      Option.filter((attrs) => attrs.itemType === "agentConversation"),
      Option.map(({ id }) => id),
    ),
    () => reintersectReferenceId(node, "agent"),
  );

export const referencedAgentIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(Array.filterMap(Array.flatMap(documents, documentNodes), referencedAgentId));

export const referencedMessageIds = (documents: ReadonlyArray<JSONContent>) =>
  Array.dedupe(
    Array.filterMap(Array.flatMap(documents, documentNodes), (node) =>
      reintersectReferenceId(node, "message"),
    ),
  );

interface ScopedMentionOptions {
  readonly attrs: MentionAttrs;
  readonly scope: SharedDocumentScope;
}

const mentionLabel = ({ attrs, scope }: ScopedMentionOptions) =>
  Match.value(attrs.itemType).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when("person", () => Option.map(nonEmptyLabel(attrs.text), (name) => `@${name}`)),
    Match.when("reintersect", () => Option.map(nonEmptyLabel(attrs.text), (name) => `@${name}`)),
    Match.when("app", () => Option.map(nonEmptyLabel(attrs.text), (name) => `@${name}`)),
    Match.when("post", () =>
      pipe(
        nonEmptyLabel(attrs.text),
        Option.filter(() => HashSet.has(scope.sharedIds, attrs.id)),
        Option.orElseSome(() => NEUTRAL_LABELS.post),
      ),
    ),
    Match.when("circle", () =>
      pipe(
        nonEmptyLabel(attrs.text),
        Option.filter(() => attrs.id === scope.teamId),
        Option.orElseSome(() => NEUTRAL_LABELS.circle),
      ),
    ),
    Match.when("agentConversation", () => Option.some(NEUTRAL_LABELS.agent)),
    Match.exhaustive,
  );

const publicMentionKey = (attrs: MentionAttrs) =>
  Match.value(attrs.itemType).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.when("post", () => Option.some(`post:${attrs.id}`)),
    Match.when("agentConversation", () => Option.some(`agent:${attrs.id}`)),
    Match.orElse(() => Option.none()),
  );

interface PublicMentionOptions extends ScopedMentionOptions {
  readonly marks: JSONContent["marks"];
}

const publicMention = ({ attrs, scope, marks }: PublicMentionOptions) =>
  pipe(
    publicMentionKey(attrs),
    Option.flatMap((key) => publicTarget({ scope, key })),
    Option.map(({ url, title }) =>
      linkText({
        label: Option.getOrElse(nonEmptyLabel(attrs.text), () => title),
        href: url,
        marks,
      }),
    ),
  );

const keepsMention = ({ attrs, scope }: ScopedMentionOptions) =>
  Match.value(attrs.itemType).pipe(
    Match.when("person", () => Option.isSome(nonEmptyLabel(attrs.text))),
    Match.when("post", () => HashSet.has(scope.sharedIds, attrs.id)),
    Match.when("circle", () => attrs.id === scope.teamId),
    Match.orElse(() => false),
  );

const keptReference = (options: SanitizeOptions, node: JSONContent) => {
  if (options.keepNodes) return viewerReference({ node, scope: options.scope });

  return options.keepExternalReferences ? externalReferenceChip(node) : Option.none();
};

const mirroredBlock = (scope: SharedDocumentScope, node: JSONContent) =>
  pipe(
    Either.getRight(decodeIntegrationBlockAttrs(node.attrs)),
    Option.flatMap((attrs) =>
      Option.map(
        HashMap.get(scope.blockMirrors ?? HashMap.empty<string, string>(), attrs.blockId),
        (blockId): JSONContent => ({ type: INTEGRATION_BLOCK, attrs: { ...attrs, blockId } }),
      ),
    ),
  );

const pollSummary = (node: JSONContent) =>
  Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs), {
    onNone: () => [],
    onSome: ({ question, options }) => [
      ...Option.toArray(Option.map(nonEmptyLabel(question), textParagraphNode)),
      ...Array.match(
        Array.filterMap(options, ({ label }) => nonEmptyLabel(label)),
        {
          onEmpty: () => [],
          onNonEmpty: (labels) => [bulletListNode(Array.map(labels, (label) => [textNode(label)]))],
        },
      ),
    ],
  });

const tableCellAttrs = (attrs: JSONContent["attrs"]) =>
  pipe(
    Option.fromNullable(attrs),
    Option.map((present) => ({
      attrs: Record.filter(present, (_, key) => Array.contains(TABLE_CELL_ATTRS, key)),
    })),
    Option.getOrElse(() => ({})),
  );

const sanitizeNode =
  (options: SanitizeOptions) =>
  (node: JSONContent): ReadonlyArray<JSONContent> => {
    const { scope, keepNodes } = options;
    const children = () => Array.flatMap(node.content ?? [], sanitizeNode(options));
    const kept = (candidate: JSONContent) => (keepNodes ? keptNode(candidate) : candidate);

    return Match.value(node.type).pipe(
      Match.withReturnType<ReadonlyArray<JSONContent>>(),
      Match.when("mention", () =>
        Option.match(mentionAttrsOption(node.attrs), {
          onNone: () => [],
          onSome: (attrs) => {
            const mapped =
              attrs.itemType === "person"
                ? Option.flatMap(Option.fromNullable(scope.personMentionIds), (ids) =>
                    HashMap.get(ids, attrs.id),
                  )
                : Option.none();

            if (Option.isSome(mapped)) {
              return [{ ...keptNode(node), attrs: { ...node.attrs, id: mapped.value } }];
            }

            if (keepNodes && keepsMention({ attrs, scope })) return [keptNode(node)];

            return Option.getOrElse(publicMention({ attrs, scope, marks: node.marks }), () =>
              Option.match(mentionLabel({ attrs, scope }), {
                onNone: () => [],
                onSome: (label) => labelText(label, node.marks),
              }),
            );
          },
        }),
      ),
      Match.when("quote", () => [sanitizeQuote({ node, scope, keepNodes, children })]),
      Match.when("externalReference", () =>
        Option.match(keptReference(options, node), {
          onNone: () => referenceInline({ node, scope }),
          onSome: (reference) => [reference],
        }),
      ),
      Match.when("referenceBlock", () =>
        pipe(
          embedReferenceBlock(node),
          Option.map(keptNode),
          Option.orElse(() => keptReference(options, node)),
          Option.match({
            onNone: () => [paragraphNode(referenceInline({ node, scope }))],
            onSome: (reference) => [reference],
          }),
        ),
      ),
      Match.whenOr("table", "tableRow", (type) => [kept({ type, content: [...children()] })]),
      Match.whenOr("tableHeader", "tableCell", (type) => [
        kept({ type, ...tableCellAttrs(node.attrs), content: [...children()] }),
      ]),
      Match.when("poll", () => (keepNodes ? [keptNode(node)] : pollSummary(node))),
      Match.when(INTEGRATION_BLOCK, () =>
        keepNodes
          ? [keptNode(node)]
          : Option.match(mirroredBlock(scope, node), {
              onNone: () => Array.map(integrationBlockLines(node.attrs), textParagraphNode),
              onSome: (mirrored) => [mirrored],
            }),
      ),
      Match.when("text", () => [keptNode(node)]),
      Match.orElse(() => [
        kept(
          Option.match(Option.fromNullable(node.content), {
            onNone: () => node,
            onSome: () => ({ ...node, content: [...children()] }),
          }),
        ),
      ]),
    );
  };

const sanitizeDocument = (options: SanitizeOptions, document: JSONContent) =>
  Option.getOrElse(Array.head(sanitizeNode(options)(document)), () => documentNode());

export const sanitizeSharedDocument = (scope: SharedDocumentScope, document: JSONContent) =>
  sanitizeDocument({ scope, keepNodes: false, keepExternalReferences: false }, document);

export const sanitizeSharedPrompt = (scope: SharedDocumentScope, document: JSONContent) =>
  sanitizeDocument({ scope, keepNodes: false, keepExternalReferences: true }, document);

export const sanitizeViewerDocument = (scope: ViewerDocumentScope, document: JSONContent) =>
  sanitizeDocument({ scope, keepNodes: true }, document);
