import type {
  AttributeSpec,
  MarkType,
  NodeType,
  Schema as ProseMirrorSchema,
} from "@tiptap/pm/model";
import { StoryJsonValueSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Hash, Option, pipe, Record, Schema } from "effect";
import fjsh from "fast-json-stable-hash";

const attrsDescriptor = (attrs: Record.ReadonlyRecord<string, AttributeSpec> = {}) =>
  Record.map(attrs, (spec) =>
    "default" in spec
      ? {
          hasDefault: true,
          default: pipe(
            Schema.decodeUnknownOption(StoryJsonValueSchema)(spec.default),
            Option.getOrNull,
          ),
        }
      : { hasDefault: false, default: null },
  );

const nodeDescriptor = (type: NodeType) => ({
  name: type.name,
  group: type.spec.group ?? null,
  content: type.spec.content ?? null,
  marks: type.spec.marks ?? null,
  inline: type.isInline,
  atom: type.isAtom,
  attrs: attrsDescriptor(type.spec.attrs),
});

const markDescriptor = (type: MarkType) => ({
  name: type.name,
  group: type.spec.group ?? null,
  excludes: type.spec.excludes ?? null,
  inclusive: type.spec.inclusive ?? null,
  spanning: type.spec.spanning ?? null,
  attrs: attrsDescriptor(type.spec.attrs),
});

export const schemaFingerprint = (schema: ProseMirrorSchema) => {
  const canonical = fjsh.stringify({
    topNode: schema.topNodeType.name,
    nodes: Array.map(Record.values(schema.nodes), nodeDescriptor),
    marks: Array.map(Record.values(schema.marks), markDescriptor),
  });

  return `${Hash.string(canonical).toString(36)}.${canonical.length.toString(36)}`;
};
