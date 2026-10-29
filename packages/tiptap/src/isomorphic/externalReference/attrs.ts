import type { JSONContent } from "@tiptap/core";
import type { ParseReferenceUrlOptions } from "./types.ts";
import { linkHostname, normalizeLinkUrl, parseLinkUrl } from "@reintersect/effect/links";
import {
  REINTERSECT_REFERENCE_LABELS,
  ReintersectReferenceKindSchema,
} from "@reintersect/effect/schema/connectorResources";
import {
  integrationReferenceTargetOf,
  isReintersectAppUrl,
  parseExternalReferenceUrl as parseConnectorReferenceUrl,
  parseExternalReferenceIdentifier,
  parseReintersectReferenceLocation,
  parseReintersectReferenceUrl,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { classifyReferenceUrl } from "@reintersect/effect/schema/referenceUrls";
import { withoutTypographicDashes } from "@reintersect/effect/schema/singleLineText";
import { Match, Option, pipe, Schema, String } from "effect";

export { parseExternalReferenceIdentifier };

const WEB_DISPLAY_PATH_MAX_LENGTH = 40;

const parseNodeReferenceUrl = (value: string) => {
  const target = parseConnectorReferenceUrl(value);

  return target?.provider === "granola" && target.kind === "share" ? undefined : target;
};

interface ReintersectReferenceIdentity {
  readonly kind: keyof typeof REINTERSECT_REFERENCE_LABELS;
  readonly identifier: string;
  readonly url: string;
}

const reintersectAttrsOf = ({ kind, identifier, url }: ReintersectReferenceIdentity) => ({
  provider: "reintersect" as const,
  identifier: `${kind}:${identifier}`,
  url,
  title: null,
});

interface AttrsIdentity {
  readonly provider: string;
  readonly identifier: string;
  readonly url: string;
}

const matchesConnectorTarget = ({ provider, identifier, url }: AttrsIdentity) => {
  const target = parseNodeReferenceUrl(url);

  return target?.provider === provider && target.identifier === identifier && target.url === url;
};

const matchesWebTarget = ({ identifier, url }: AttrsIdentity) =>
  parseWebReferenceUrl(url)?.identifier === identifier && identifier === normalizeLinkUrl(url);

const matchesReintersectTarget = ({ identifier, url }: AttrsIdentity) => {
  const target = parseReintersectReferenceLocation(url);

  return (
    target !== undefined &&
    target.url === url &&
    reintersectAttrsOf(target).identifier === identifier
  );
};

export const ExternalReferenceAttrsSchema = Schema.Struct({
  provider: Schema.Literal("linear", "github", "granola", "web", "reintersect", "integration"),
  identifier: Schema.String,
  url: Schema.String,
  title: Schema.transform(
    Schema.NullOr(Schema.String.pipe(Schema.maxLength(1024))),
    Schema.NullOr(Schema.String),
    {
      strict: true,
      decode: (title) => (title === null ? null : withoutTypographicDashes(title)),
      encode: (title) => title,
    },
  ),
}).pipe(
  Schema.filter((attrs) =>
    Match.value(attrs.provider).pipe(
      Match.when("web", () => matchesWebTarget(attrs)),
      Match.when("reintersect", () => matchesReintersectTarget(attrs)),
      Match.when("integration", () => integrationReferenceTargetOf(attrs) !== undefined),
      Match.orElse(() => matchesConnectorTarget(attrs)),
    ),
  ),
);

export type ExternalReferenceAttrs = typeof ExternalReferenceAttrsSchema.Type;

const toAttrs = ({
  provider,
  identifier,
  url,
}: Pick<ExternalReferenceAttrs, "provider" | "identifier" | "url">) => ({
  provider,
  identifier,
  url,
  title: null,
});

export const parseExternalReferenceUrl = (value: string) => {
  const target = parseNodeReferenceUrl(value);

  return target ? toAttrs(target) : undefined;
};

export const parseReferenceUrl = (
  value: string,
  { appOrigins, shareOrigins }: ParseReferenceUrlOptions,
) => {
  const connector = parseExternalReferenceUrl(value);
  if (connector) return connector;

  const appUrl = parseLinkUrl(value).pipe(
    Option.filter((url) => isReintersectAppUrl(url, { extraOrigins: appOrigins })),
  );
  if (Option.isSome(appUrl)) {
    const target = parseReintersectReferenceUrl(value, { extraOrigins: appOrigins });

    return target ? reintersectAttrsOf(target) : undefined;
  }
  if (classifyReferenceUrl(value, { shareOrigins })._tag !== "web") return;

  const page = parseWebReferenceUrl(value);

  return page ? toAttrs(page) : undefined;
};

const truncatePath = (path: string) =>
  path.length > WEB_DISPLAY_PATH_MAX_LENGTH
    ? `${path.slice(0, WEB_DISPLAY_PATH_MAX_LENGTH - 1)}…`
    : path;

export const webReferenceDisplayUrl = (identifier: string) =>
  Option.match(parseLinkUrl(identifier), {
    onNone: () => identifier,
    onSome: ({ pathname }) =>
      `${linkHostname(identifier)}${truncatePath(pathname.replace(/\/+$/u, ""))}`,
  });

const isReintersectReferenceKind = Schema.is(ReintersectReferenceKindSchema);

const reintersectReferenceLabel = (identifier: string) => {
  const kind = identifier.slice(0, identifier.indexOf(":"));

  return REINTERSECT_REFERENCE_LABELS[isReintersectReferenceKind(kind) ? kind : "post"];
};

export interface StoryReferenceTitleSource {
  readonly emoji: string | null;
  readonly title: string;
}

const trimmedText = (value: string | null) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

export const storyReferenceTitle = ({ emoji, title }: StoryReferenceTitleSource) =>
  Option.map(trimmedText(title), (text) =>
    Option.match(trimmedText(emoji), {
      onNone: () => text,
      onSome: (glyph) => `${glyph} ${text}`,
    }),
  );

export const externalReferenceLabel = ({
  identifier,
  provider,
  title,
  url,
}: ExternalReferenceAttrs) =>
  Match.value(provider).pipe(
    Match.when("granola", () => title ?? identifier),
    Match.when("web", () => title ?? webReferenceDisplayUrl(identifier)),
    Match.when("integration", () => title ?? webReferenceDisplayUrl(url)),
    Match.when("reintersect", () => title ?? reintersectReferenceLabel(identifier)),
    Match.orElse(() => (title ? `${identifier} · ${title}` : identifier)),
  );

export const externalReferenceText = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(value), {
    onNone: () => "",
    onSome: (attrs) => `${externalReferenceLabel(attrs)} (${attrs.url})`,
  });

interface ExternalReferenceAnchorTextOptions {
  readonly block?: boolean;
}

export const externalReferenceAnchorText = (
  value: unknown,
  { block = false }: ExternalReferenceAnchorTextOptions = {},
) =>
  Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(value), {
    onNone: () => "",
    onSome: (attrs) => {
      if (attrs.provider === "reintersect" && attrs.identifier.startsWith("message:"))
        return block
          ? `${REINTERSECT_REFERENCE_LABELS.message}\n`
          : REINTERSECT_REFERENCE_LABELS.message;

      return block ? "" : externalReferenceText(attrs);
    },
  });

export const makeExternalReferenceNode = (attrs: ExternalReferenceAttrs): JSONContent => ({
  type: "externalReference",
  attrs: Schema.decodeUnknownSync(ExternalReferenceAttrsSchema)(attrs),
});
