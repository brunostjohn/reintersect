import type { FlowChild } from "./spacing.ts";
import { describe, expect, it } from "vitest";
import { ANATOMY_SPACE, BLOCK_UI_SPACING_PX, blockAnatomy, flowEntries } from "./spacing.ts";

const node = (type: string, attrs?: FlowChild["attrs"], content?: FlowChild["content"]) => ({
  type,
  attrs,
  content,
});

const slot = (name: string) => node("uiAudienceSlot", { slot: name });

const SLOT_TYPES: { readonly [name: string]: string } = {
  slot_metrics: "uiMetrics",
  slot_zone: "uiActions",
  slot_merge: "uiButton",
};

const slotTypeOf = (name: string) => SLOT_TYPES[name];

const spaces = (children: ReadonlyArray<FlowChild>) =>
  flowEntries({ children, slotTypeOf }).map(({ index, type, space }) => [index, type, space]);

describe("BLOCK_UI_SPACING_PX", () => {
  it("keeps the group gap at least twice the flow gap and wider than the tight gap", () => {
    expect(BLOCK_UI_SPACING_PX.group).toBeGreaterThanOrEqual(BLOCK_UI_SPACING_PX.flow * 2);
    expect(BLOCK_UI_SPACING_PX.flow).toBeGreaterThan(BLOCK_UI_SPACING_PX.tight);
    expect(BLOCK_UI_SPACING_PX.none).toBe(0);
  });
});

describe("flowEntries", () => {
  it("drops dividers at the edges and next to another divider", () => {
    expect(
      spaces([
        node("uiDivider"),
        node("uiText"),
        node("uiDivider"),
        node("uiDivider"),
        node("uiFacts"),
        node("uiDivider"),
      ]),
    ).toStrictEqual([
      [1, "uiText", "none"],
      [2, "uiDivider", "flow"],
      [4, "uiFacts", "flow"],
    ]);
  });

  it("drops a divider left at the edge once its neighbour is hidden or unsupported", () => {
    expect(
      spaces([node("uiText"), node("uiDivider"), slot("slot_hidden"), node("uiUnsupported")]),
    ).toStrictEqual([[0, "uiText", "none"]]);
  });

  it("gives the first entry no space, groups a group gap and pairs a tight gap", () => {
    expect(
      spaces([
        node("uiText"),
        node("uiMetaList"),
        node("uiSection"),
        node("uiProgress"),
        node("uiProgress"),
        node("uiTable"),
      ]),
    ).toStrictEqual([
      [0, "uiText", "none"],
      [1, "uiMetaList", "tight"],
      [2, "uiSection", "group"],
      [3, "uiProgress", "group"],
      [4, "uiProgress", "tight"],
      [5, "uiTable", "flow"],
    ]);
  });

  it("spaces a divider beside a group with the flow gap on both sides", () => {
    expect(spaces([node("uiSection"), node("uiDivider"), node("uiCallout")])).toStrictEqual([
      [0, "uiSection", "none"],
      [1, "uiDivider", "flow"],
      [2, "uiCallout", "flow"],
    ]);
  });

  it("spaces a visible slot as the node it holds and skips a hidden one", () => {
    expect(
      spaces([node("uiText"), slot("slot_metrics"), slot("slot_hidden"), node("uiStack")]),
    ).toStrictEqual([
      [0, "uiText", "none"],
      [1, "uiMetrics", "flow"],
      [3, "uiStack", "group"],
    ]);
  });

  it("treats every slot as hidden without a resolver", () => {
    expect(flowEntries({ children: [slot("slot_metrics"), node("uiText")] })).toStrictEqual([
      { index: 1, type: "uiText", space: "none" },
    ]);
  });
});

describe("blockAnatomy", () => {
  const header = node("uiHeader");
  const footer = node("uiFooter");
  const promote = node("uiButton", {
    buttonType: "action",
    label: "Promote",
    action: { ref: "a0" },
  });
  const openRun = node("uiButton", {
    buttonType: "link",
    label: "Open run",
    href: "https://ci.example.com/run/1",
  });
  const zone = node("uiActions", undefined, [promote]);
  const SLOT_NODES: { readonly [name: string]: FlowChild } = {
    slot_zone: zone,
    slot_merge: node("uiButton", { buttonType: "action", label: "Merge", action: { ref: "a1" } }),
  };
  const slotNodeOf = (name: string) => SLOT_NODES[name];
  const staticMode = (control: FlowChild) => control.attrs?.buttonType !== "action";

  it("places the header, the body, the root zone and the footer", () => {
    expect(
      blockAnatomy({ children: [header, node("uiText"), node("uiFacts"), zone, footer] }),
    ).toStrictEqual({
      header: 0,
      body: [
        { index: 1, type: "uiText", space: ANATOMY_SPACE.headerToBody },
        { index: 2, type: "uiFacts", space: "flow" },
      ],
      zone: { index: 3, space: ANATOMY_SPACE.bodyToRootZone },
      footer: 4,
    });
  });

  it("spaces a zone straight under the header with the header gap", () => {
    expect(blockAnatomy({ children: [header, zone] }).zone).toStrictEqual({
      index: 1,
      space: ANATOMY_SPACE.headerToRootZone,
    });
  });

  it("accepts a header-only block", () => {
    expect(blockAnatomy({ children: [header] })).toStrictEqual({
      header: 0,
      body: [],
      zone: undefined,
      footer: undefined,
    });
  });

  it("reads a root slot that holds the actions as the root zone", () => {
    expect(
      blockAnatomy({ children: [node("uiText"), slot("slot_zone")], slotTypeOf, slotNodeOf }),
    ).toMatchObject({ body: [{ index: 0, type: "uiText", space: "none" }], zone: { index: 1 } });
  });

  it("leaves no zone when every button in it is hidden from the viewer", () => {
    const hiddenZone = node("uiActions", undefined, [slot("slot_hidden"), slot("slot_other")]);
    const anatomy = blockAnatomy({
      children: [node("uiText"), hiddenZone],
      slotTypeOf,
      slotNodeOf,
    });

    expect(anatomy.zone).toBeUndefined();
    expect(anatomy.body).toStrictEqual([{ index: 0, type: "uiText", space: "none" }]);
  });

  it("keeps a zone when one of its slots holds a button this viewer can see", () => {
    const mixedZone = node("uiActions", undefined, [slot("slot_hidden"), slot("slot_merge")]);

    expect(
      blockAnatomy({ children: [node("uiText"), mixedZone], slotTypeOf, slotNodeOf }).zone,
    ).toStrictEqual({ index: 1, space: ANATOMY_SPACE.bodyToRootZone });
  });

  it("leaves no zone gap when the mode hides every button in the zone", () => {
    const interactiveOnly = node("uiActions", undefined, [promote, slot("slot_merge")]);
    const anatomy = blockAnatomy({
      children: [node("uiText"), interactiveOnly],
      slotTypeOf,
      slotNodeOf,
      isControlVisible: staticMode,
    });

    expect(anatomy.zone).toBeUndefined();
    expect(anatomy.body).toStrictEqual([{ index: 0, type: "uiText", space: "none" }]);
  });

  it("keeps the zone gap when a link button still shows in that mode", () => {
    const withLink = node("uiActions", undefined, [promote, openRun]);

    expect(
      blockAnatomy({ children: [node("uiText"), withLink], isControlVisible: staticMode }).zone,
    ).toStrictEqual({ index: 1, space: ANATOMY_SPACE.bodyToRootZone });
  });
});
