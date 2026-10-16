import type { BlockUiLeafName } from "#isomorphic/blockUi/names.ts";
import { EMPTY_TEXT, LEAF_TEXT } from "./leafText.ts";
import { uiChartText, uiTableText } from "./tableText.ts";

export const BLOCK_UI_LEAF_TEXT: {
  readonly [Name in BlockUiLeafName]: (attrs: unknown) => string;
} = {
  ...LEAF_TEXT,
  uiMenuSeparator: EMPTY_TEXT,
  uiDivider: EMPTY_TEXT,
  uiTable: uiTableText,
  uiChart: uiChartText,
  uiUnsupported: EMPTY_TEXT,
  uiAudienceSlot: EMPTY_TEXT,
  uiUnsupportedInline: EMPTY_TEXT,
};
