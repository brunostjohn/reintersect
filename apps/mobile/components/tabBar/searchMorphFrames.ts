import type { SearchGlassShape, SearchGlassStage } from "@/components/tabBar/types";
import { TAB_CAPSULE_INSET, TAB_ROW_INSET } from "@/components/tabBar/tabSlotGeometry";
import {
  TAB_BAR_GUTTER,
  TAB_BAR_HEIGHT,
  TAB_BAR_SEARCH_GAP,
  tabBarBottomOffset,
} from "@/lib/tabBar/geometry";

export const SEARCH_FIELD_HEIGHT = 48;
export const SEARCH_TOOLBAR_SPACER = 8;
export const SEARCH_FADE_MS = 160;
export const SEARCH_ROW_FADE_END = 0.3;
export const SEARCH_MORPH_SPRING = { response: 0.3, dampingFraction: 0.75 } as const;
export const SEARCH_MORPH_SETTLE_MS = 450;
export const SEARCH_CLOSE_LAND_MS = 400;
export const SEARCH_ICONS_AT_MS = 40;
export const SEARCH_ICONS_IN_MS = 220;
export const SEARCH_BAR_RETURN_AT_MS = 220;
export const SEARCH_BAR_FADE_MS = 80;
export const SEARCH_SWITCH_AT_MS = 0;
export const SEARCH_CONTENT_IN = { delay: 0.1, duration: 0.18 } as const;
export const SEARCH_CONTENT_OUT = { duration: 0.05 } as const;
export const SEARCH_HAND_MS = 120;
export const SEARCH_EDGE_IN_MS = 140;
export const SEARCH_FIELD_GLYPH_SIZE = 17;
export const SEARCH_CANCEL_GLYPH_SIZE = 21.7;
export const SEARCH_FIELD_FONT_SIZE = 17;
export const SEARCH_FIELD_GLYPH_CENTRE = 22 + 1 / 3;
export const SEARCH_FIELD_GLYPH_DROP = -1 / 3;
export const SEARCH_FIELD_TEXT_LEFT = 40.67;
export const SEARCH_RETURN_GLYPH_SIZE = 24;

const TOOLBAR_ITEM_SPACING = 6;
const TOOLBAR_HOME_INDICATOR_OVERLAP = 6;
const FOCUSED_GAP = 12;
const SEARCH_COVER_LEAD = 32;
const CAPSULE_INSET_Y = 6;
const COLLAPSED_CAPSULE_INSET = 4;

export const searchToolbarInset = (safeBottom: number) =>
  safeBottom > 0 ? safeBottom - TOOLBAR_HOME_INDICATOR_OVERLAP : tabBarBottomOffset(safeBottom);

export interface SearchGlassGeometry {
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly safeBottom: number;
}

export interface SearchGlassLayoutOptions extends SearchGlassGeometry {
  readonly stage: SearchGlassStage;
}

const barShapes = ({ windowWidth, windowHeight, safeBottom }: SearchGlassGeometry) => {
  const y = windowHeight - tabBarBottomOffset(safeBottom) - TAB_BAR_HEIGHT;
  const searchX = windowWidth - TAB_BAR_GUTTER - TAB_BAR_HEIGHT;

  return [
    {
      id: "lead",
      x: TAB_BAR_GUTTER,
      y,
      width: searchX - TAB_BAR_SEARCH_GAP - TAB_BAR_GUTTER,
      height: TAB_BAR_HEIGHT,
    },
    { id: "search", x: searchX, y, width: TAB_BAR_HEIGHT, height: TAB_BAR_HEIGHT },
  ] as const satisfies ReadonlyArray<SearchGlassShape>;
};

const focusedShapes = ({ windowWidth, windowHeight, safeBottom }: SearchGlassGeometry) => {
  const inset = searchToolbarInset(safeBottom);
  const y = windowHeight - inset - SEARCH_FIELD_HEIGHT;
  const cancelX = windowWidth - inset - SEARCH_FIELD_HEIGHT;

  return [
    {
      id: "search",
      x: inset,
      y,
      width: cancelX - FOCUSED_GAP - inset,
      height: SEARCH_FIELD_HEIGHT,
    },
    { id: "cancel", x: cancelX, y, width: SEARCH_FIELD_HEIGHT, height: SEARCH_FIELD_HEIGHT },
  ] as const satisfies ReadonlyArray<SearchGlassShape>;
};

const unfocusedShapes = ({ windowWidth, windowHeight, safeBottom }: SearchGlassGeometry) => {
  const inset = searchToolbarInset(safeBottom);
  const y = windowHeight - inset - SEARCH_FIELD_HEIGHT;
  const fieldX = inset + SEARCH_FIELD_HEIGHT + SEARCH_TOOLBAR_SPACER + TOOLBAR_ITEM_SPACING * 2;

  return [
    { id: "lead", x: inset, y, width: SEARCH_FIELD_HEIGHT, height: SEARCH_FIELD_HEIGHT },
    {
      id: "search",
      x: fieldX,
      y,
      width: windowWidth - inset - fieldX,
      height: SEARCH_FIELD_HEIGHT,
    },
  ] as const satisfies ReadonlyArray<SearchGlassShape>;
};

const STAGE_SHAPES = {
  bar: barShapes,
  focused: focusedShapes,
  unfocused: unfocusedShapes,
} satisfies Record<
  SearchGlassStage,
  (geometry: SearchGlassGeometry) => ReadonlyArray<SearchGlassShape>
>;

export const searchGlassShapes = (
  options: SearchGlassLayoutOptions,
): ReadonlyArray<SearchGlassShape> => STAGE_SHAPES[options.stage](options);

export interface ReturnGlyphCentreOptions {
  readonly stage: SearchGlassStage;
  readonly slot: number;
  readonly slotWidth: number;
}

export const returnGlyphCentre = ({ stage, slot, slotWidth }: ReturnGlyphCentreOptions) =>
  stage === "bar" && slot >= 0 ? TAB_ROW_INSET + slotWidth * (slot + 0.5) : SEARCH_FIELD_HEIGHT / 2;

export interface ReturnCapsuleOptions {
  readonly stage: SearchGlassStage;
  readonly slot: number;
  readonly slotWidth: number;
}

export const returnCapsule = ({ stage, slot, slotWidth }: ReturnCapsuleOptions) =>
  stage === "bar" && slot >= 0
    ? {
        x: TAB_ROW_INSET + TAB_CAPSULE_INSET + slotWidth * slot,
        width: Math.max(slotWidth - TAB_CAPSULE_INSET * 2, 0),
        height: TAB_BAR_HEIGHT - CAPSULE_INSET_Y * 2,
      }
    : {
        x: COLLAPSED_CAPSULE_INSET,
        width: SEARCH_FIELD_HEIGHT - COLLAPSED_CAPSULE_INSET * 2,
        height: SEARCH_FIELD_HEIGHT - COLLAPSED_CAPSULE_INSET * 2,
      };

export const searchCoverTop = (shapes: ReadonlyArray<SearchGlassShape>) =>
  Math.min(...shapes.map((shape) => shape.y)) - SEARCH_COVER_LEAD;
