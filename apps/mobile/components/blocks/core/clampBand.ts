import type { LabelRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { BlockTypeRole } from "./type";
import { graphemeLength } from "@reintersect/tiptap/isomorphic/blockUi";
import { Match } from "effect";
import { BoundedMap } from "./boundedMap";
import { BLOCK_UI_GLYPH_PX, CLAMP_SURELY_OVER, CLAMP_SURELY_UNDER } from "./type";

export type ClampBand = "over" | "under" | "unsure";

export type ToggleState = "shown" | "reserved" | "absent";

const OVERFLOW_MEMORY_SIZE = 500;

const overflowMemory = new BoundedMap<string, boolean>(OVERFLOW_MEMORY_SIZE);

export const LABEL_TYPE_ROLE = {
  title: "label",
  chip: "caption",
  action: "label",
  tab: "label",
  option: "body",
  field: "label",
  column: "caption",
  meta: "meta",
  description: "meta",
  cell: "body",
  quote: "body",
  prose: "body",
  body: "body",
} as const satisfies { readonly [Role in LabelRole]: BlockTypeRole };

export interface ClampBandOptions {
  readonly text: string | undefined;
  readonly width: number;
  readonly typeRole: BlockTypeRole;
  readonly lines: number;
  readonly breaks?: number;
}

export const clampBand = ({ text, width, typeRole, lines, breaks = 0 }: ClampBandOptions) => {
  if (text === undefined || width <= 0 || !Number.isFinite(lines)) return "unsure";

  const estimate = (graphemeLength(text) * BLOCK_UI_GLYPH_PX[typeRole]) / width + breaks;

  return Match.value(estimate).pipe(
    Match.when(
      (value) => value > lines * CLAMP_SURELY_OVER,
      (): ClampBand => "over",
    ),
    Match.when(
      (value) => value < lines * CLAMP_SURELY_UNDER,
      (): ClampBand => "under",
    ),
    Match.orElse((): ClampBand => "unsure"),
  );
};

export interface OverflowKeyOptions extends ClampBandOptions {
  readonly role: LabelRole;
}

export const overflowKeyOf = ({
  role,
  text,
  width,
  typeRole,
  lines,
  breaks = 0,
}: OverflowKeyOptions) =>
  text === undefined
    ? undefined
    : `${role}:${typeRole}:${lines}:${breaks}:${Math.round(width)}:${text}`;

export const rememberedOverflow = (key: string | undefined) =>
  key === undefined ? undefined : overflowMemory.get(key);

export const rememberOverflow = (key: string | undefined, overflowing: boolean) => {
  if (key !== undefined) overflowMemory.set(key, overflowing);
};

export interface ToggleStateOptions {
  readonly band: ClampBand;
  readonly overflowing: boolean | undefined;
  readonly expanded: boolean;
}

export const toggleState = ({ band, overflowing, expanded }: ToggleStateOptions): ToggleState => {
  if (expanded) return "shown";
  if (band === "under") return "absent";

  return (overflowing ?? band === "over") ? "shown" : "reserved";
};
