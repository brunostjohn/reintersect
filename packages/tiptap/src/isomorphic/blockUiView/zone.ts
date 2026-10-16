import type { BlockUiNode, ButtonAttrs, MenuItemAttr } from "#isomorphic/blockUi/index.ts";
import { Array, Match, Option, pipe } from "effect";
import {
  AudienceSlotAttrsSchema,
  BLOCK_UI_AUDIENCE_SLOT,
  ButtonAttrsSchema,
  MenuAttrsSchema,
} from "#isomorphic/blockUi/index.ts";
import { decodeAttrs } from "./attrs.ts";
import { menuEntries } from "./structure.ts";

export type SlotNodeOf = (slot: string) => BlockUiNode | undefined;

export type ControlVisible = (control: BlockUiNode) => boolean;

export interface ZoneControlsOptions {
  readonly zone: BlockUiNode;
  readonly slotNodeOf?: SlotNodeOf | undefined;
  readonly isControlVisible?: ControlVisible | undefined;
}

interface ControlKind {
  readonly kind: "button" | "menu";
  readonly destructive: boolean;
}

interface SlottedNode {
  readonly node: BlockUiNode;
  readonly slot: string | undefined;
}

export interface ZoneControl extends ControlKind, SlottedNode {
  readonly index: number;
}

const ZONE = "uiActions";

export const slotNameOf = (child: BlockUiNode) =>
  Option.map(decodeAttrs(AudienceSlotAttrsSchema, child.attrs), ({ slot }) => slot);

export const isDestructive = (attrs: ButtonAttrs | MenuItemAttr) =>
  "intent" in attrs && attrs.intent === "destructive";

const buttonFromItem = (item: MenuItemAttr) =>
  Match.value(item).pipe(
    Match.discriminatorsExhaustive("itemType")({
      action: ({ label, icon, action, intent, confirm }): ButtonAttrs => ({
        buttonType: "action",
        label,
        icon,
        action,
        intent,
        confirm,
      }),
      link: ({ label, icon, href }): ButtonAttrs => ({ buttonType: "link", label, icon, href }),
      copy: ({ label, icon, copy }): ButtonAttrs => ({ buttonType: "copy", label, icon, copy }),
    }),
  );

export const menuAsButton = (menu: BlockUiNode) =>
  pipe(
    Array.filterMap(menuEntries(menu), ({ item }) => Option.fromNullable(item)),
    Option.liftPredicate((items: ReadonlyArray<MenuItemAttr>) => items.length === 1),
    Option.flatMap(Array.head),
    Option.map(buttonFromItem),
  );

const controlOf = (node: BlockUiNode) =>
  Match.value(node.type).pipe(
    Match.when(
      "uiButton",
      (): Option.Option<ControlKind> =>
        Option.map(decodeAttrs(ButtonAttrsSchema, node.attrs), (attrs) => ({
          kind: "button",
          destructive: isDestructive(attrs),
        })),
    ),
    Match.when(
      "uiMenu",
      (): Option.Option<ControlKind> =>
        pipe(
          decodeAttrs(MenuAttrsSchema, node.attrs),
          Option.filter(() => Array.some(menuEntries(node), ({ item }) => item !== undefined)),
          Option.map(() => ({
            kind: "menu",
            destructive: Option.exists(menuAsButton(node), isDestructive),
          })),
        ),
    ),
    Match.orElse(() => Option.none<ControlKind>()),
  );

const resolvedChild = (
  child: BlockUiNode,
  slotNodeOf: SlotNodeOf | undefined,
): Option.Option<SlottedNode> =>
  child.type === BLOCK_UI_AUDIENCE_SLOT
    ? Option.flatMap(slotNameOf(child), (slot) =>
        Option.map(Option.fromNullable(slotNodeOf?.(slot)), (node) => ({ node, slot })),
      )
    : Option.some({ node: child, slot: undefined });

export const zoneControls = ({
  zone,
  slotNodeOf,
  isControlVisible = () => true,
}: ZoneControlsOptions) =>
  Array.filterMap(zone.content ?? [], (child, index) =>
    pipe(
      resolvedChild(child, slotNodeOf),
      Option.flatMap(({ node, slot }) =>
        Option.map(controlOf(node), (control): ZoneControl => ({ ...control, index, node, slot })),
      ),
      Option.filter(({ node }) => isControlVisible(node)),
    ),
  );

export const hasVisibleControls = (options: ZoneControlsOptions) =>
  pipe(
    resolvedChild(options.zone, options.slotNodeOf),
    Option.filter(({ node }) => node.type === ZONE),
    Option.exists(({ node }) => zoneControls({ ...options, zone: node }).length > 0),
  );
