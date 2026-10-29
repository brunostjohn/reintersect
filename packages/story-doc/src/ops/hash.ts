import type { StoryMarkJson, StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node } from "@tiptap/pm/model";
import { Array, Hash, Option } from "effect";
import { stringify } from "fast-json-stable-hash";

interface SegmentsHashOptions {
  readonly block: StoryNodeJson;
  readonly segments: ReadonlyArray<ReadonlyArray<StoryNodeJson>>;
}

const joinTextRuns = (node: Node): Node =>
  node.isLeaf ? node : node.copy(Fragment.fromArray(Array.map(node.children, joinTextRuns)));

const canonicalHash = (canonical: string) =>
  `${Hash.string(canonical).toString(36)}.${canonical.length.toString(36)}`;

const canonicalMark = (mark: StoryMarkJson) => ({ type: mark.type, attrs: mark.attrs ?? {} });

const canonicalInline = (node: StoryNodeJson) => ({
  type: node.type,
  attrs: node.attrs ?? {},
  marks: Array.map(node.marks ?? [], canonicalMark),
  text: node.text ?? "",
  content: node.content ?? [],
});

type CanonicalInline = ReturnType<typeof canonicalInline>;

const joinsText = (left: CanonicalInline, right: CanonicalInline) =>
  left.type === "text" && right.type === "text" && stringify(left.marks) === stringify(right.marks);

const joinTextJson = (nodes: ReadonlyArray<CanonicalInline>) =>
  Array.reduce(nodes, Array.empty<CanonicalInline>(), (joined, node) =>
    Option.match(
      Option.filter(Array.last(joined), (last) => joinsText(last, node)),
      {
        onNone: () => Array.append(joined, node),
        onSome: (last) =>
          Array.append(Array.dropRight(joined, 1), { ...last, text: `${last.text}${node.text}` }),
      },
    ),
  );

export const blockHash = (node: Node) => canonicalHash(stringify(joinTextRuns(node).toJSON()));

export const segmentsHash = ({ block, segments }: SegmentsHashOptions) =>
  canonicalHash(
    stringify({
      type: block.type,
      attrs: block.attrs ?? {},
      segments: Array.map(segments, (segment) => joinTextJson(Array.map(segment, canonicalInline))),
    }),
  );

export const storyTitleHash = (title: StoryNodeJson) => {
  const text = Array.join(
    Array.map(title.content ?? [], (child) => child.text ?? ""),
    "",
  );

  return canonicalHash(
    stringify({
      type: title.type,
      ...(title.attrs === undefined ? {} : { attrs: title.attrs }),
      ...(text === "" ? {} : { content: [{ type: "text", text }] }),
    }),
  );
};
