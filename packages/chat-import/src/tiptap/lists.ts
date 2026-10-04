import type { JSONContent } from "#types";
import type { ListItemInput } from "./types.ts";
import { paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";
import { groupConsecutive, inlineToParagraphs } from "./blocks.ts";

interface ListEntry extends ListItemInput {
  readonly children: ReadonlyArray<ListItemInput>;
}

const levelEntries = (items: ReadonlyArray<ListItemInput>): ReadonlyArray<ListEntry> =>
  Array.match(items, {
    onEmpty: () => [],
    onNonEmpty: ([head, ...tail]) => {
      const [children, rest] = Array.span(tail, (item) => item.indent > head.indent);

      return [{ ...head, children }, ...levelEntries(rest)];
    },
  });

export const listNodes = (items: ReadonlyArray<ListItemInput>): ReadonlyArray<JSONContent> =>
  Array.map(
    groupConsecutive(levelEntries(items), (left, right) => left.ordered === right.ordered),
    (group) => ({
      type: Array.headNonEmpty(group).ordered ? "orderedList" : "bulletList",
      content: Array.map(group, (entry) => ({
        type: "listItem",
        content: [
          ...Array.match(inlineToParagraphs(entry.content), {
            onEmpty: () => [paragraphNode()],
            onNonEmpty: Array.fromIterable,
          }),
          ...listNodes(entry.children),
        ],
      })),
    }),
  );
