import type { ControlVisible, SlotNodeOf } from "./zone.ts";
import { Array, HashSet, Match, Option, pipe } from "effect";
import { BLOCK_UI_AUDIENCE_SLOT, BLOCK_UI_UNSUPPORTED } from "#isomorphic/blockUi/index.ts";
import { hasVisibleControls, slotNameOf } from "./zone.ts";

export type SpacingRole = "none" | "tight" | "flow" | "group";

export interface FlowChild {
  readonly type: string;
  readonly attrs?: { readonly [key: string]: unknown } | undefined;
  readonly content?: ReadonlyArray<FlowChild> | undefined;
}

export type SlotTypeOf = (slot: string) => string | undefined;

export interface FlowEntriesOptions {
  readonly children: ReadonlyArray<FlowChild>;
  readonly slotTypeOf?: SlotTypeOf | undefined;
}

export interface BlockAnatomyOptions extends FlowEntriesOptions {
  readonly slotNodeOf?: SlotNodeOf | undefined;
  readonly isControlVisible?: ControlVisible | undefined;
}

export interface FlowEntry {
  readonly index: number;
  readonly type: string;
  readonly space: SpacingRole;
}

export interface BlockAnatomy {
  readonly header: number | undefined;
  readonly body: ReadonlyArray<FlowEntry>;
  readonly zone: { readonly index: number; readonly space: SpacingRole } | undefined;
  readonly footer: number | undefined;
}

export const BLOCK_UI_SPACING_PX = {
  none: 0,
  tight: 8,
  flow: 12,
  group: 24,
} as const satisfies { readonly [Role in SpacingRole]: number };

export const ANATOMY_SPACE = {
  headerToBody: "flow",
  headerToRootZone: "flow",
  bodyToRootZone: "group",
  bodyToFormZone: "flow",
} as const satisfies { readonly [Gap: string]: SpacingRole };

const DIVIDER = "uiDivider";

const ZONE = "uiActions";

const GROUP_TYPES = HashSet.make(
  "uiSection",
  "uiColumns",
  "uiTabs",
  "uiForm",
  "uiStack",
  "uiCallout",
);

const TIGHT_PAIRS = HashSet.make(
  "uiText>uiMetaList",
  "uiProgress>uiProgress",
  "uiText>uiAvatarStack",
);

interface Placed {
  readonly child: FlowChild;
  readonly index: number;
}

interface Resolved {
  readonly index: number;
  readonly type: string;
}

const resolvedTypeOf = (child: FlowChild, slotTypeOf: SlotTypeOf | undefined) =>
  child.type === BLOCK_UI_AUDIENCE_SLOT
    ? Option.flatMap(slotNameOf(child), (slot) => Option.fromNullable(slotTypeOf?.(slot)))
    : Option.some(child.type);

const placed = (children: ReadonlyArray<FlowChild>) =>
  Array.map(children, (child, index): Placed => ({ child, index }));

const resolve = (items: ReadonlyArray<Placed>, slotTypeOf: SlotTypeOf | undefined) =>
  Array.filterMap(items, ({ child, index }) =>
    pipe(
      resolvedTypeOf(child, slotTypeOf),
      Option.filter((type) => type !== BLOCK_UI_UNSUPPORTED),
      Option.map((type): Resolved => ({ index, type })),
    ),
  );

const withoutStrayDividers = (resolved: ReadonlyArray<Resolved>) =>
  Array.filter(
    resolved,
    ({ type }, position) =>
      type !== DIVIDER ||
      (position > 0 &&
        resolved[position - 1].type !== DIVIDER &&
        Array.some(Array.drop(resolved, position + 1), (next) => next.type !== DIVIDER)),
  );

const spaceBetween = (previous: string, current: string) =>
  Match.value([previous, current] as const).pipe(
    Match.when(
      (pair) => Array.some(pair, (type) => type === DIVIDER),
      (): SpacingRole => "flow",
    ),
    Match.when(
      (pair) => Array.some(pair, (type) => HashSet.has(GROUP_TYPES, type)),
      (): SpacingRole => "group",
    ),
    Match.when(
      (pair) => HashSet.has(TIGHT_PAIRS, Array.join(pair, ">")),
      (): SpacingRole => "tight",
    ),
    Match.orElse((): SpacingRole => "flow"),
  );

const spaced = (resolved: ReadonlyArray<Resolved>) => {
  const kept = withoutStrayDividers(resolved);

  return Array.map(
    kept,
    ({ index, type }, position): FlowEntry => ({
      index,
      type,
      space: position === 0 ? "none" : spaceBetween(kept[position - 1].type, type),
    }),
  );
};

export const flowEntries = ({ children, slotTypeOf }: FlowEntriesOptions) =>
  spaced(resolve(placed(children), slotTypeOf));

const indexOfType = (item: Option.Option<Placed>, type: string) =>
  Option.getOrUndefined(
    Option.map(
      Option.filter(item, ({ child }) => child.type === type),
      ({ index }) => index,
    ),
  );

const zoneSpace = (hasBody: boolean, hasHeader: boolean) =>
  Match.value({ hasBody, hasHeader }).pipe(
    Match.when({ hasBody: true }, (): SpacingRole => ANATOMY_SPACE.bodyToRootZone),
    Match.when({ hasHeader: true }, (): SpacingRole => ANATOMY_SPACE.headerToRootZone),
    Match.orElse((): SpacingRole => "none"),
  );

export const blockAnatomy = ({
  children,
  slotTypeOf,
  slotNodeOf,
  isControlVisible,
}: BlockAnatomyOptions): BlockAnatomy => {
  const items = placed(children);
  const header = indexOfType(Array.head(items), "uiHeader");
  const footer = indexOfType(Array.last(items), "uiFooter");
  const middle = Array.filter(items, ({ index }) => index !== header && index !== footer);
  const zoneItem = Option.filter(Array.last(middle), ({ child }) =>
    Option.contains(resolvedTypeOf(child, slotTypeOf), ZONE),
  );
  const bodyItems = Option.isSome(zoneItem) ? Array.dropRight(middle, 1) : middle;
  const body = Array.map(spaced(resolve(bodyItems, slotTypeOf)), (entry, position) =>
    position === 0 && header !== undefined
      ? { ...entry, space: ANATOMY_SPACE.headerToBody }
      : entry,
  );
  const zone = pipe(
    zoneItem,
    Option.filter(({ child }) => hasVisibleControls({ zone: child, slotNodeOf, isControlVisible })),
    Option.map(({ index }) => ({
      index,
      space: zoneSpace(body.length > 0, header !== undefined),
    })),
    Option.getOrUndefined,
  );

  return { header, body, zone, footer };
};
