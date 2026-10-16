import type { IntegrationBlockTree, IntegrationBlockTreeNode } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { splitAudiences } from "./audience";
import { locateInTree } from "./tree";

const text = (
  value: string,
  attrs?: IntegrationBlockTreeNode["attrs"],
): IntegrationBlockTreeNode => ({
  type: "uiText",
  ...(attrs === undefined ? {} : { attrs }),
  content: [{ type: "text", text: value }],
});

const tree = (...content: ReadonlyArray<IntegrationBlockTreeNode>): IntegrationBlockTree => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Release" },
  content,
});

describe("splitAudiences", () => {
  it("replaces every audience subtree with a slot and keeps public nodes in place", () => {
    const split = splitAudiences(
      tree(
        text("Everyone"),
        text("Only me", { audience: { kind: "creator" } }),
        {
          type: "uiStack",
          attrs: { audience: { kind: "roles", roles: ["admin"] } },
          content: [text("Admins"), text("Owners too")],
        },
        text("Bruno and Fabia", { audience: { kind: "members", memberIds: ["m1", "m2"] } }),
      ),
    );

    expect(split.tree.content).toEqual([
      text("Everyone"),
      { type: "uiAudienceSlot", attrs: { slot: "slot_0" } },
      { type: "uiAudienceSlot", attrs: { slot: "slot_1" } },
      { type: "uiAudienceSlot", attrs: { slot: "slot_2" } },
    ]);
    expect(split.slots.map(({ slot, audience }) => [slot, audience.kind])).toEqual([
      ["slot_0", "creator"],
      ["slot_1", "roles"],
      ["slot_2", "members"],
    ]);
    expect(split.slots[0]?.tree).toEqual(tree(text("Only me", {})));
    expect(split.slots[1]?.tree).toEqual(
      tree({ type: "uiStack", attrs: {}, content: [text("Admins"), text("Owners too")] }),
    );
    expect(split.slots[2]?.tree).toEqual(tree(text("Bruno and Fabia", {})));
  });

  it("finds audiences below public containers", () => {
    const split = splitAudiences(
      tree({
        type: "uiStack",
        content: [text("Everyone"), text("Only me", { audience: { kind: "creator" } })],
      }),
    );

    expect(split.tree.content).toEqual([
      {
        type: "uiStack",
        content: [text("Everyone"), { type: "uiAudienceSlot", attrs: { slot: "slot_0" } }],
      },
    ]);
    expect(split.slots.map(({ slot }) => slot)).toEqual(["slot_0"]);
  });

  it("gives each audience button in the action zone its own slot", () => {
    const button = (label: string, attrs: IntegrationBlockTreeNode["attrs"] = {}) => ({
      type: "uiButton",
      attrs: { buttonType: "action", label, action: { ref: "a0" }, ...attrs },
    });
    const split = splitAudiences(
      tree(text("Release"), {
        type: "uiActions",
        content: [button("Open"), button("Merge", { audience: { kind: "creator" } })],
      }),
    );

    expect(split.tree.content).toEqual([
      text("Release"),
      {
        type: "uiActions",
        content: [button("Open"), { type: "uiAudienceSlot", attrs: { slot: "slot_0" } }],
      },
    ]);
    expect(split.slots[0]?.tree).toEqual(tree(button("Merge")));
  });

  it("leaves a tree without audiences untouched", () => {
    const plain = tree(text("Everyone"), { type: "uiDivider" });

    expect(splitAudiences(plain)).toEqual({ tree: plain, slots: [] });
  });
});

describe("locateInTree", () => {
  it("locates content in the public tree or in the slot that holds it", () => {
    const { tree: publicTree, slots } = splitAudiences(
      tree(text("Public"), text("Secret", { audience: { kind: "creator" } })),
    );
    const holds = (value: string) => (candidate: IntegrationBlockTree) =>
      JSON.stringify(candidate).includes(value);

    const slotFor = (value: string) =>
      Option.map(locateInTree(publicTree, slots, holds(value)), (location) =>
        location.map(({ slot }) => slot),
      );

    expect(slotFor("Public")).toEqual(Option.some([]));
    expect(slotFor("Secret")).toEqual(Option.some(["slot_0"]));
    expect(slotFor("Missing")).toEqual(Option.none());
  });
});
