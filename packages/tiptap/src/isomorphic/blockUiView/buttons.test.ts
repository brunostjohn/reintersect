import type { BlockUiDocument, BlockUiNode } from "#isomorphic/blockUi/index.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { actionZoneEntries, buttonPresentation, primaryZoneOf, ROW_BUTTON } from "./buttons.ts";
import { menuAsButton } from "./zone.ts";

const node = (
  type: string,
  attrs?: BlockUiNode["attrs"],
  content?: ReadonlyArray<BlockUiNode>,
): BlockUiNode => ({ type, attrs, content });

const CONFIRM = { title: "Delete this deploy?" };

const action = (label: string, ref: string) =>
  node("uiButton", { buttonType: "action", label, action: { ref } });

const destructive = (label: string, ref: string) =>
  node("uiButton", {
    buttonType: "action",
    label,
    action: { ref },
    intent: "destructive",
    confirm: CONFIRM,
  });

const link = (label: string) =>
  node("uiButton", { buttonType: "link", label, href: "https://ci.example.com/run/1" });

const item = (label: string) =>
  node("uiMenuItem", { itemType: "copy", label, copy: label.toLowerCase() });

const menu = (...items: ReadonlyArray<BlockUiNode>) => node("uiMenu", { label: "More" }, items);

const slot = (name: string) => node("uiAudienceSlot", { slot: name });

const zone = (...children: ReadonlyArray<BlockUiNode>) => node("uiActions", undefined, children);

const document = (...content: ReadonlyArray<BlockUiNode>): BlockUiDocument => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy" },
  content,
});

const roles = (entries: ReturnType<typeof actionZoneEntries>) =>
  entries.map(({ index, kind, presentation }) => [index, kind, presentation.role]);

describe("actionZoneEntries", () => {
  it("makes the first button primary and every other control secondary at the zone size", () => {
    const entries = actionZoneEntries({
      zone: zone(
        action("Promote", "a0"),
        link("Open run"),
        menu(item("Copy id"), item("Copy url")),
      ),
      primary: true,
    });

    expect(roles(entries)).toStrictEqual([
      [0, "button", "primary"],
      [1, "button", "secondary"],
      [2, "menu", "secondary"],
    ]);
    expect(entries.every(({ presentation }) => presentation.size === "md")).toBe(true);
  });

  it("never makes a destructive button primary and passes primary to the next button", () => {
    expect(
      roles(
        actionZoneEntries({
          zone: zone(destructive("Delete", "a0"), action("Retry", "a1")),
          primary: true,
        }),
      ),
    ).toStrictEqual([
      [0, "button", "destructive"],
      [1, "button", "primary"],
    ]);
  });

  it("leaves every button secondary when the zone does not hold the block's primary", () => {
    expect(
      roles(actionZoneEntries({ zone: zone(action("Promote", "a0")), primary: false })),
    ).toStrictEqual([[0, "button", "secondary"]]);
  });

  it("shows a one-item destructive menu with the danger treatment", () => {
    const deleteItem = node("uiMenuItem", {
      itemType: "action",
      label: "Delete",
      action: { ref: "a2" },
      intent: "destructive",
      confirm: CONFIRM,
    });

    expect(roles(actionZoneEntries({ zone: zone(menu(deleteItem)), primary: true }))).toStrictEqual(
      [[0, "menu", "destructive"]],
    );
  });

  it("skips controls it cannot read and menus with no items", () => {
    expect(
      roles(
        actionZoneEntries({
          zone: zone(
            node("uiButton", { buttonType: "action", label: "Promote" }),
            menu(),
            link("Open"),
          ),
          primary: true,
        }),
      ),
    ).toStrictEqual([[2, "button", "primary"]]);
  });

  it("resolves slot-held buttons for the viewer before choosing the primary", () => {
    const shared = zone(slot("slot_merge"), link("Open run"));
    const maintainer = (name: string) =>
      name === "slot_merge" ? action("Merge", "a0") : undefined;

    expect(roles(actionZoneEntries({ zone: shared, primary: true }))).toStrictEqual([
      [1, "button", "primary"],
    ]);

    const entries = actionZoneEntries({ zone: shared, primary: true, slotNodeOf: maintainer });

    expect(roles(entries)).toStrictEqual([
      [0, "button", "primary"],
      [1, "button", "secondary"],
    ]);
    expect(entries[0]).toMatchObject({ slot: "slot_merge", node: { attrs: { label: "Merge" } } });
    expect(entries[1]).toMatchObject({ slot: undefined, node: { attrs: { label: "Open run" } } });
  });

  it("drops controls the current mode hides before choosing the primary", () => {
    const staticMode = (control: BlockUiNode) => control.attrs?.buttonType !== "action";

    expect(
      roles(
        actionZoneEntries({
          zone: zone(action("Promote", "a0"), link("Open run")),
          primary: true,
          isControlVisible: staticMode,
        }),
      ),
    ).toStrictEqual([[1, "button", "primary"]]);
  });

  it("returns nothing when every control in the zone is hidden from the viewer", () => {
    expect(
      actionZoneEntries({ zone: zone(slot("slot_a"), slot("slot_b")), primary: true }),
    ).toStrictEqual([]);
  });
});

describe("buttonPresentation", () => {
  it("sizes row buttons small as accessories and keeps destructive intent", () => {
    expect(
      buttonPresentation({
        attrs: { buttonType: "link", label: "Open", href: "https://example.com" },
        context: "row",
      }),
    ).toStrictEqual(ROW_BUTTON);
    expect(
      buttonPresentation({
        attrs: {
          buttonType: "action",
          label: "Delete",
          action: { ref: "a0" },
          intent: "destructive",
          confirm: CONFIRM,
        },
        context: "row",
      }),
    ).toStrictEqual({ role: "destructive", size: "sm" });
    expect(
      buttonPresentation({
        attrs: { buttonType: "copy", label: "Copy", copy: "x" },
        context: "zone",
      }),
    ).toStrictEqual({ role: "secondary", size: "md" });
  });
});

describe("menuAsButton", () => {
  it("turns a one-item menu into the matching button and keeps its confirm", () => {
    const deleteItem = node("uiMenuItem", {
      itemType: "action",
      label: "Delete",
      action: { ref: "a2" },
      intent: "destructive",
      confirm: CONFIRM,
    });

    expect(menuAsButton(menu(node("uiMenuSeparator"), deleteItem))).toStrictEqual(
      Option.some({
        buttonType: "action",
        label: "Delete",
        icon: undefined,
        action: { ref: "a2" },
        intent: "destructive",
        confirm: CONFIRM,
      }),
    );
    expect(menuAsButton(menu(item("Copy id")))).toStrictEqual(
      Option.some({ buttonType: "copy", label: "Copy id", icon: undefined, copy: "copy id" }),
    );
  });

  it("keeps a menu with several items", () => {
    expect(menuAsButton(menu(item("Copy id"), item("Copy url")))).toStrictEqual(Option.none());
  });
});

describe("primaryZoneOf", () => {
  const form = node("uiForm", undefined, [
    node("uiTextInput", { input: "note", label: "Note" }),
    zone(node("uiButton", { buttonType: "submit", label: "Send" })),
  ]);

  it("prefers the root zone over a form", () => {
    expect(
      primaryZoneOf({
        content: [node("uiText"), form, zone(action("Promote", "a0"))],
        slotTrees: [],
      }),
    ).toBe("root");
  });

  it("falls back to the only form when the block has no root zone", () => {
    expect(primaryZoneOf({ content: [node("uiText"), form], slotTrees: [] })).toBe("form");
  });

  it("gives no primary to a block with two forms and no root zone", () => {
    expect(
      primaryZoneOf({ content: [form, node("uiSection", undefined, [form])], slotTrees: [] }),
    ).toBe("none");
  });

  it("counts forms in the viewer's slot trees", () => {
    expect(
      primaryZoneOf({ content: [node("uiText"), slot("slot_form")], slotTrees: [document(form)] }),
    ).toBe("form");
    expect(primaryZoneOf({ content: [form, slot("slot_form")], slotTrees: [document(form)] })).toBe(
      "none",
    );
  });

  it("reads a slot-held root zone the viewer can see", () => {
    const slotTypeOf = (name: string) => (name === "slot_zone" ? "uiActions" : undefined);
    const slotNodeOf = (name: string) =>
      name === "slot_zone" ? zone(action("Promote", "a0")) : undefined;

    expect(
      primaryZoneOf({ content: [form, slot("slot_zone")], slotTrees: [], slotTypeOf, slotNodeOf }),
    ).toBe("root");
    expect(primaryZoneOf({ content: [form, slot("slot_zone")], slotTrees: [] })).toBe("form");
  });

  it("gives the form the primary when the viewer can see none of the root zone's buttons", () => {
    const maintainerOnly = zone(slot("slot_merge"));
    const viewer = () => undefined;
    const maintainer = (name: string) =>
      name === "slot_merge" ? action("Merge", "a0") : undefined;

    expect(
      primaryZoneOf({ content: [form, maintainerOnly], slotTrees: [], slotNodeOf: viewer }),
    ).toBe("form");
    expect(
      primaryZoneOf({ content: [form, maintainerOnly], slotTrees: [], slotNodeOf: maintainer }),
    ).toBe("root");
  });

  it("gives the form the primary when the mode hides every root zone button", () => {
    const staticMode = (control: BlockUiNode) => control.attrs?.buttonType !== "action";

    expect(
      primaryZoneOf({
        content: [form, zone(action("Promote", "a0"))],
        slotTrees: [],
        isControlVisible: staticMode,
      }),
    ).toBe("form");
    expect(
      primaryZoneOf({
        content: [form, zone(action("Promote", "a0"), link("Open run"))],
        slotTrees: [],
        isControlVisible: staticMode,
      }),
    ).toBe("root");
  });
});
