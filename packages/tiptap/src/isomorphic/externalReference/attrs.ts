import type { JSONContent } from "@tiptap/core";
import {
  parseExternalReferenceIdentifier,
  parseExternalReferenceUrl as parseReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { Option, Schema } from "effect";

export { parseExternalReferenceIdentifier };

export const ExternalReferenceAttrsSchema = Schema.Struct({
  provider: Schema.Literal("linear", "github"),
  identifier: Schema.String,
  url: Schema.String,
  title: Schema.NullOr(Schema.String.pipe(Schema.maxLength(1024))),
}).pipe(
  Schema.filter((attrs) => {
    const target = parseReferenceUrl(attrs.url);

    return (
      target?.provider === attrs.provider &&
      target.identifier === attrs.identifier &&
      target.url === attrs.url
    );
  }),
);

export type ExternalReferenceAttrs = typeof ExternalReferenceAttrsSchema.Type;

export const parseExternalReferenceUrl = (value: string) => {
  const target = parseReferenceUrl(value);

  return target
    ? { provider: target.provider, identifier: target.identifier, url: target.url, title: null }
    : undefined;
};

export const externalReferenceLabel = ({ identifier, title }: ExternalReferenceAttrs) =>
  title ? `${identifier} · ${title}` : identifier;

export const externalReferenceText = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(value), {
    onNone: () => "",
    onSome: (attrs) => `${externalReferenceLabel(attrs)} (${attrs.url})`,
  });

export const makeExternalReferenceNode = (attrs: ExternalReferenceAttrs): JSONContent => ({
  type: "externalReference",
  attrs: Schema.decodeUnknownSync(ExternalReferenceAttrsSchema)(attrs),
});
