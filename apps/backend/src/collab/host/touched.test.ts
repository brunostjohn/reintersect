import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { STORY_FRAGMENT } from "@reintersect/story-doc";
import { bulletList, listItem, paragraph, text } from "@reintersect/story-doc/testing";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, Order } from "effect";
import * as Y from "yjs";
import { docOf, P1, P3 } from "#collab/owner/testFixtures";
import { writeFragment } from "#collab/owner/yjs";
import { touchedBlockIds } from "./touched";

const CLIENT = { source: "connection" };

const CORE = docOf(
  P1,
  bulletList(
    "l1",
    listItem("li1", paragraph("pa", text("Draft"))),
    listItem("li2", paragraph("pb", text("Keep"))),
  ),
  P3,
);

const docWith = (node: Node) => {
  const doc = new Y.Doc({ gc: true });

  writeFragment({ doc, node });

  return doc;
};

const childrenOf = (parent: Y.XmlFragment) =>
  Array.filter(parent.toArray(), (child): child is Y.XmlElement => child instanceof Y.XmlElement);

const elementById = (parent: Y.XmlFragment, blockId: string): Option.Option<Y.XmlElement> =>
  Array.findFirst(childrenOf(parent), (child) =>
    child.getAttribute(STORY_BLOCK_ID_ATTR) === blockId
      ? Option.some(child)
      : elementById(child, blockId),
  );

const touchedBy = (edit: (fragment: Y.XmlFragment) => void) => {
  const doc = docWith(CORE);
  const fragment = doc.getXmlFragment(STORY_FRAGMENT);
  const touched: Array<string> = [];
  const observer = (events: Parameters<Parameters<Y.XmlFragment["observeDeep"]>[0]>[0]) =>
    touched.push(...touchedBlockIds(events));

  fragment.observeDeep(observer);
  doc.transact(() => edit(fragment), CLIENT);
  fragment.unobserveDeep(observer);
  doc.destroy();

  return Array.sort(touched, Order.string);
};

const indexOf = (fragment: Y.XmlFragment, blockId: string) =>
  Array.findFirstIndex(
    fragment.toArray(),
    (child) => child instanceof Y.XmlElement && child.getAttribute(STORY_BLOCK_ID_ATTR) === blockId,
  ).pipe(Option.getOrThrow);

describe("touchedBlockIds", () => {
  it("walks typing inside a nested paragraph up to that paragraph only", () => {
    expect(
      touchedBy((fragment) => {
        const [textNode] = Option.getOrThrow(elementById(fragment, "pa")).toArray();

        if (textNode instanceof Y.XmlText) textNode.insert(0, "Early ");
      }),
    ).toEqual(["pa"]);
  });

  it("names a block inserted in the transaction", () => {
    expect(
      touchedBy((fragment) => {
        const inserted = new Y.XmlElement("paragraph");

        inserted.setAttribute(STORY_BLOCK_ID_ATTR, "p9");
        fragment.insert(1, [inserted]);
      }),
    ).toEqual(["p9"]);
  });

  it("reads the id of a block deleted in the transaction", () => {
    expect(touchedBy((fragment) => fragment.delete(indexOf(fragment, "p3"), 1))).toEqual(["p3"]);
  });

  it("names every block inside a deleted list item and the list that held it", () => {
    expect(
      touchedBy((fragment) => Option.getOrThrow(elementById(fragment, "l1")).delete(1, 1)),
    ).toEqual(["l1", "li2", "pb"]);
  });

  it("names a block whose attributes changed", () => {
    expect(
      touchedBy((fragment) =>
        Option.getOrThrow(elementById(fragment, "p1")).setAttribute("textAlign", "center"),
      ),
    ).toEqual(["p1"]);
  });

  it("finds no block for an edit outside every block", () => {
    expect(
      touchedBy((fragment) => {
        const [title] = fragment.toArray();

        if (title instanceof Y.XmlElement) title.insert(0, [new Y.XmlText("Launch ")]);
      }),
    ).toEqual([]);
  });
});
