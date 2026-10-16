import { blockUiSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";
import { block, line, node } from "#svelte/nodes/blockUi/frame/storyTree.ts";
import { tabsKeysOf } from "./tabsKeys";

const tabs = () =>
  node("uiTabs", undefined, [
    node("uiTab", { label: "Checks" }, [line("All green")]),
    node("uiTab", { label: "Files" }, [line("4 files")]),
  ]);

const parse = () =>
  Node.fromJSON(
    blockUiSchema(),
    block(
      "Two services",
      node("uiSection", { title: "api" }, [tabs()]),
      node("uiSection", { title: "web" }, [tabs()]),
    ),
  );

const keysOf = (root: Node, scope: string) => [...tabsKeysOf(root, scope).values()];

describe("tabsKeysOf", () => {
  it("keys tab groups with the same labels apart by their place in the block", () => {
    expect(keysOf(parse(), "block")).toStrictEqual(["tabs:block:0", "tabs:block:1"]);
  });

  it("gives the same group the same key when the block renders again", () => {
    expect(keysOf(parse(), "block")).toStrictEqual(keysOf(parse(), "block"));
  });

  it("keeps an audience slot's groups apart from the block's own", () => {
    expect(keysOf(parse(), "slot_2")).toStrictEqual(["tabs:slot_2:0", "tabs:slot_2:1"]);
  });
});
