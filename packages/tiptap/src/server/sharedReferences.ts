import type { JSONContent } from "@tiptap/core";
import type { SharedDocumentScope, ViewerDocumentScope } from "./types.ts";
import {
  REINTERSECT_REFERENCE_LABELS,
  ReintersectReferenceKindSchema,
} from "@reintersect/effect/schema/connectorResources";
import { parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import { Array, HashMap, HashSet, Match, Option, pipe, Schema } from "effect";
import { ExternalReferenceAttrsSchema, paragraphNode, textNode } from "#isomorphic/index.ts";
import { keptNode, labelText, linkText, NEUTRAL_LABELS, nonEmptyLabel } from "./sharedNodes.ts";

const REFERENCE_NODE_TYPES: ReadonlyArray<string | undefined> = [
  "externalReference",
  "referenceBlock",
];

const ReferenceAttrsSchema = Schema.Struct({
  provider: Schema.String,
  identifier: Schema.String,
  title: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
});

const ReintersectIdentifierSchema = Schema.TemplateLiteralParser(
  ReintersectReferenceKindSchema,
  ":",
  Schema.NonEmptyString,
);

type ReferenceAttrs = typeof ReferenceAttrsSchema.Type;

type ReintersectKind = typeof ReintersectReferenceKindSchema.Type;

const referenceAttrs = (node: JSONContent) =>
  Schema.decodeUnknownOption(ReferenceAttrsSchema)(node.attrs);

const reintersectTarget = ({ provider, identifier }: ReferenceAttrs) =>
  pipe(
    Option.liftPredicate(identifier, () => provider === "reintersect"),
    Option.flatMap(Schema.decodeUnknownOption(ReintersectIdentifierSchema)),
    Option.map(([kind, , id]) => ({ kind, id })),
  );

export const reintersectReferenceId = (node: JSONContent, kind: ReintersectKind) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => Array.contains(REFERENCE_NODE_TYPES, type)),
    Option.flatMap(referenceAttrs),
    Option.flatMap(reintersectTarget),
    Option.filter((target) => target.kind === kind),
    Option.map(({ id }) => id),
  );

interface ScopedReferenceOptions {
  readonly attrs: ReferenceAttrs;
  readonly scope: SharedDocumentScope;
}

const reintersectLabel = ({ attrs, scope }: ScopedReferenceOptions) =>
  Option.match(reintersectTarget(attrs), {
    onNone: () => NEUTRAL_LABELS.post,
    onSome: ({ kind, id }) =>
      pipe(
        Match.value(kind),
        Match.withReturnType<Option.Option<string>>(),
        Match.when("post", () =>
          Option.filter(nonEmptyLabel(attrs.title), () => HashSet.has(scope.sharedIds, id)),
        ),
        Match.when("call", () =>
          Option.flatMap(HashMap.get(scope.calls, id), ({ title }) =>
            Option.orElse(nonEmptyLabel(attrs.title), () => nonEmptyLabel(title)),
          ),
        ),
        Match.orElse(() => Option.none()),
        Option.getOrElse(() => NEUTRAL_LABELS[kind]),
      ),
  });

const externalReferenceAttrs = (node: JSONContent) =>
  Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs);

export const embedReferenceBlock = (node: JSONContent) =>
  pipe(
    externalReferenceAttrs(node),
    Option.filter(({ provider, url }) => provider === "web" && Option.isSome(parseEmbedUrl(url))),
    Option.map(({ provider, identifier, url, title }) => ({
      ...node,
      attrs: { provider, identifier, url, title },
    })),
  );

export const externalReferenceChip = (node: JSONContent) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => type === "externalReference"),
    Option.flatMap(externalReferenceAttrs),
    Option.filter(({ provider }) => provider !== "reintersect"),
    Option.map(() => keptNode(node)),
  );

const externalLink = (node: JSONContent) =>
  Option.match(externalReferenceAttrs(node), {
    onNone: () => [],
    onSome: ({ url, title }) => [
      textNode(
        Option.getOrElse(nonEmptyLabel(title), () => url),
        [{ type: "link", attrs: { href: url } }],
      ),
    ],
  });

export interface ScopedNodeOptions {
  readonly node: JSONContent;
  readonly scope: SharedDocumentScope;
}

export interface PublicTargetOptions {
  readonly scope: SharedDocumentScope;
  readonly key: string;
}

export const publicTarget = ({ scope, key }: PublicTargetOptions) =>
  Option.flatMap(Option.fromNullable(scope.publicLinks), HashMap.get(key));

interface ReintersectInlineOptions extends ScopedReferenceOptions {
  readonly marks: JSONContent["marks"];
}

const reintersectInline = ({ attrs, scope, marks }: ReintersectInlineOptions) =>
  Option.match(publicTarget({ scope, key: attrs.identifier }), {
    onNone: () => labelText(reintersectLabel({ attrs, scope }), marks),
    onSome: ({ url, title }) =>
      linkText({
        label: Option.getOrElse(nonEmptyLabel(attrs.title), () => title),
        href: url,
        marks,
      }),
  });

export const referenceInline = ({ node, scope }: ScopedNodeOptions) =>
  Option.match(referenceAttrs(node), {
    onNone: () => [],
    onSome: (attrs) =>
      attrs.provider === "reintersect"
        ? reintersectInline({ attrs, scope, marks: node.marks })
        : externalLink(node),
  });

interface ViewerReferenceOptions {
  readonly node: JSONContent;
  readonly scope: ViewerDocumentScope;
}

const viewerReintersectAttrs = ({ node, scope }: ViewerReferenceOptions) =>
  Option.flatMap(referenceAttrs(node), (attrs) =>
    Option.flatMap(reintersectTarget(attrs), ({ kind, id }) =>
      Match.value(kind).pipe(
        Match.withReturnType<Option.Option<Readonly<Record<string, string>>>>(),
        Match.when("post", () =>
          Option.map(
            Option.liftPredicate(id, (postId) => HashSet.has(scope.sharedIds, postId)),
            (postId) => ({ url: scope.conversationUrl(postId) }),
          ),
        ),
        Match.when("call", () =>
          Option.map(HashMap.get(scope.calls, id), ({ callId, url }) => ({
            identifier: `call:${callId}`,
            url,
          })),
        ),
        Match.when("decision", () =>
          Option.map(HashMap.get(scope.decisions, id), ({ title, url }) => ({
            url,
            title: Option.getOrElse(nonEmptyLabel(attrs.title), () => title),
          })),
        ),
        Match.orElse(() => Option.none()),
      ),
    ),
  );

export const viewerReference = ({ node, scope }: ViewerReferenceOptions) =>
  Option.flatMap(externalReferenceAttrs(node), ({ provider }) => {
    if (provider !== "reintersect") return Option.some(keptNode(node));

    const messageId = reintersectReferenceId(node, "message");

    if (Option.isSome(messageId))
      return pipe(
        Option.fromNullable(scope.messages),
        Option.flatMap((messages) => HashMap.get(messages, messageId.value)),
        Option.map(({ url }) => {
          const link = textNode(REINTERSECT_REFERENCE_LABELS.message, [
            { type: "link", attrs: { href: url } },
          ]);

          return node.type === "referenceBlock" ? paragraphNode([link]) : link;
        }),
      );

    return Option.map(viewerReintersectAttrs({ node, scope }), (visible) => ({
      ...keptNode(node),
      attrs: { ...node.attrs, ...visible },
    }));
  });
