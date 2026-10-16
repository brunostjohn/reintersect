import type { EmbedTarget } from "@reintersect/effect/schema/embeds";
import type { JSONContent } from "@tiptap/core";
import type { SlackReferenceResource, SlackRenderContext } from "./types.ts";
import { linkHostname } from "@reintersect/effect/links";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { EMBED_PROVIDER_NAMES, parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import { parseExternalReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { Data, Match, Option, pipe, Record, Schema, String } from "effect";
import { externalReferenceLabel } from "#isomorphic/index.ts";

const ReferenceAttrsSchema = Schema.Struct({
  provider: Schema.Literal("linear", "github", "granola", "web", "reintersect", "integration"),
  identifier: Schema.String,
  url: Schema.String,
  title: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
});

export type SlackReferenceAttrs = typeof ReferenceAttrsSchema.Type;

const ReintersectIdentifierSchema = Schema.TemplateLiteralParser(
  Schema.Literal("post", "decision", "agent", "call"),
  ":",
  Schema.NonEmptyString,
);

const CONNECTOR_NAMES: Readonly<Record<string, string>> = {
  linear: "Linear",
  github: "GitHub",
  granola: "Granola",
};

const CONNECTOR_KINDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  linear: { issue: "Linear issue", project: "Linear project", cycle: "Linear cycle" },
  github: {
    pull_request: "GitHub pull request",
    issue: "GitHub issue",
    repository: "GitHub repository",
    file: "GitHub file",
    workflow: "GitHub workflow",
    run: "GitHub workflow run",
    job: "GitHub job",
  },
  granola: { note: "Granola note", share: "Granola note" },
};

export type ReferenceTarget = Data.TaggedEnum<{
  Connector: { readonly attrs: SlackReferenceAttrs; readonly kindLabel: string };
  Web: { readonly attrs: SlackReferenceAttrs };
  Integration: { readonly attrs: SlackReferenceAttrs };
  Embed: { readonly attrs: SlackReferenceAttrs; readonly embed: EmbedTarget };
  Conversation: { readonly attrs: SlackReferenceAttrs };
  Decision: { readonly attrs: SlackReferenceAttrs; readonly id: string };
  Call: { readonly attrs: SlackReferenceAttrs; readonly id: string };
}>;

export const ReferenceTarget = Data.taggedEnum<ReferenceTarget>();

const targetKind = (target: object) =>
  "kind" in target && typeof target.kind === "string" ? target.kind : "issue";

const connectorKindLabel = ({ provider, url }: SlackReferenceAttrs) =>
  pipe(
    Option.fromNullable(parseExternalReferenceUrl(url)),
    Option.flatMap((target) =>
      Option.flatMap(Record.get(CONNECTOR_KINDS, provider), (kinds) =>
        Record.get(kinds, targetKind(target)),
      ),
    ),
    Option.orElse(() => Record.get(CONNECTOR_NAMES, provider)),
    Option.getOrElse(() => provider),
  );

const reintersectTarget = (attrs: SlackReferenceAttrs) =>
  Option.flatMap(
    Schema.decodeUnknownOption(ReintersectIdentifierSchema)(attrs.identifier),
    ([kind, , id]) =>
      Match.value(kind).pipe(
        Match.withReturnType<Option.Option<ReferenceTarget>>(),
        Match.when("post", () => Option.some(ReferenceTarget.Conversation({ attrs }))),
        Match.when("decision", () => Option.some(ReferenceTarget.Decision({ attrs, id }))),
        Match.when("call", () => Option.some(ReferenceTarget.Call({ attrs, id }))),
        Match.orElse(() => Option.none()),
      ),
  );

const classify = (attrs: SlackReferenceAttrs) =>
  Match.value(attrs.provider).pipe(
    Match.withReturnType<Option.Option<ReferenceTarget>>(),
    Match.when("reintersect", () => reintersectTarget(attrs)),
    Match.when("integration", () => Option.some(ReferenceTarget.Integration({ attrs }))),
    Match.when("web", () =>
      Option.some(
        Option.match(parseEmbedUrl(attrs.url), {
          onNone: () => ReferenceTarget.Web({ attrs }),
          onSome: (embed) => ReferenceTarget.Embed({ attrs, embed }),
        }),
      ),
    ),
    Match.orElse(() =>
      Option.some(ReferenceTarget.Connector({ attrs, kindLabel: connectorKindLabel(attrs) })),
    ),
  );

export const referenceTargetOf = (node: JSONContent) =>
  Option.flatMap(Schema.decodeUnknownOption(ReferenceAttrsSchema)(node.attrs), classify);

export const referenceResource = (context: SlackRenderContext, attrs: SlackReferenceAttrs) =>
  Record.get(context.resources.references, connectViewReferenceKey(attrs));

export const referenceKey = (attrs: SlackReferenceAttrs) =>
  `reference:${connectViewReferenceKey(attrs)}`;

const nonEmpty = (value: string | null | undefined) =>
  Option.filter(Option.map(Option.fromNullable(value), String.trim), String.isNonEmpty);

export const referenceTitle = (
  attrs: SlackReferenceAttrs,
  resource: Option.Option<SlackReferenceResource>,
) =>
  pipe(
    Option.flatMap(resource, ({ title }) => nonEmpty(title)),
    Option.orElse(() => nonEmpty(attrs.title)),
    Option.getOrElse(() => externalReferenceLabel(attrs)),
  );

export const webHost = (attrs: SlackReferenceAttrs) => linkHostname(attrs.url);

export const referenceSuffix = (target: ReferenceTarget) =>
  ReferenceTarget.$match(target, {
    Connector: ({ attrs, kindLabel }) =>
      attrs.provider === "granola" ? kindLabel : `${kindLabel} ${attrs.identifier}`,
    Web: ({ attrs }) => webHost(attrs),
    Integration: ({ attrs }) => webHost(attrs),
    Embed: ({ embed }) => EMBED_PROVIDER_NAMES[embed._tag],
    Conversation: () => "Conversation",
    Decision: () => "Decision",
    Call: () => "Call",
  });
