import type { DOMOutputSpec } from "@tiptap/pm/model";
import { domOutputSpecToHTMLString } from "@tiptap/static-renderer";
import { Array, Predicate, Record } from "effect";

const omitNullishAttributes = (spec: DOMOutputSpec): DOMOutputSpec => {
  if (!Array.isArray<DOMOutputSpec>(spec)) return spec;

  const [tag, ...parts] = spec;

  return [
    tag,
    ...parts.map((part) => {
      if (Array.isArray<DOMOutputSpec>(part)) return omitNullishAttributes(part);
      if (!Predicate.isRecord(part)) return part;

      return Record.filter(part, Predicate.isNotNullable);
    }),
  ];
};

export const domOutputSpecToHTML = (spec: DOMOutputSpec) =>
  domOutputSpecToHTMLString(omitNullishAttributes(spec));
