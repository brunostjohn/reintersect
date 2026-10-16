import type {
  BlockUiDocument,
  BlockUiNode,
  ButtonAttrs,
  MenuItemAttr,
} from "#isomorphic/blockUi/index.ts";
import type { SlotTypeOf } from "./spacing.ts";
import type { ControlVisible, SlotNodeOf, ZoneControl } from "./zone.ts";
import { Array, Option } from "effect";
import { blockAnatomy } from "./spacing.ts";
import { descendantsOf } from "./structure.ts";
import { isDestructive, zoneControls } from "./zone.ts";

export type ButtonRole = "primary" | "secondary" | "accessory" | "destructive";

export type ButtonSize = "md" | "sm";

export interface ButtonPresentation {
  readonly role: ButtonRole;
  readonly size: ButtonSize;
}

export type PrimaryZone = "root" | "form" | "none";

export type ButtonContext = "zone" | "row";

export interface ActionZoneEntry {
  readonly index: number;
  readonly kind: "button" | "menu";
  readonly presentation: ButtonPresentation;
  readonly node: BlockUiNode;
  readonly slot: string | undefined;
}

export const ROW_BUTTON: ButtonPresentation = { role: "accessory", size: "sm" };

const ZONE_BUTTON: ButtonPresentation = { role: "secondary", size: "md" };

const CONTEXT_PRESENTATION = {
  zone: ZONE_BUTTON,
  row: ROW_BUTTON,
} as const satisfies { readonly [Context in ButtonContext]: ButtonPresentation };

export interface ButtonPresentationOptions {
  readonly attrs: ButtonAttrs | MenuItemAttr;
  readonly context: ButtonContext;
}

export const buttonPresentation = ({
  attrs,
  context,
}: ButtonPresentationOptions): ButtonPresentation =>
  isDestructive(attrs)
    ? { ...CONTEXT_PRESENTATION[context], role: "destructive" }
    : CONTEXT_PRESENTATION[context];

const roleOf = (control: ZoneControl, primaryIndex: number | undefined): ButtonRole => {
  if (control.destructive) return "destructive";

  return control.index === primaryIndex ? "primary" : "secondary";
};

export interface ActionZoneEntriesOptions {
  readonly zone: BlockUiNode;
  readonly primary: boolean;
  readonly slotNodeOf?: SlotNodeOf | undefined;
  readonly isControlVisible?: ControlVisible | undefined;
}

export const actionZoneEntries = ({ primary, ...options }: ActionZoneEntriesOptions) => {
  const controls = zoneControls(options);
  const primaryIndex = primary
    ? Option.getOrUndefined(
        Option.map(
          Array.findFirst(controls, ({ kind, destructive }) => kind === "button" && !destructive),
          ({ index }) => index,
        ),
      )
    : undefined;

  return Array.map(
    controls,
    (control): ActionZoneEntry => ({
      index: control.index,
      kind: control.kind,
      node: control.node,
      slot: control.slot,
      presentation: { role: roleOf(control, primaryIndex), size: ZONE_BUTTON.size },
    }),
  );
};

export interface PrimaryZoneOfOptions {
  readonly content: ReadonlyArray<BlockUiNode>;
  readonly slotTrees: ReadonlyArray<BlockUiDocument>;
  readonly slotTypeOf?: SlotTypeOf | undefined;
  readonly slotNodeOf?: SlotNodeOf | undefined;
  readonly isControlVisible?: ControlVisible | undefined;
}

export const primaryZoneOf = ({
  content,
  slotTrees,
  ...slots
}: PrimaryZoneOfOptions): PrimaryZone => {
  if (blockAnatomy({ children: content, ...slots }).zone !== undefined) return "root";

  const forms = Array.filter(
    descendantsOf([...content, ...Array.flatMap(slotTrees, (tree) => tree.content)]),
    (node) => node.type === "uiForm",
  );

  return forms.length === 1 ? "form" : "none";
};
