import type { NodeType } from "@tiptap/pm/model";
import type { FuzzProfile, FuzzTheme, Placement } from "./types.ts";
import { reachableDepth } from "./placement.ts";

type Weights = { readonly [name: string]: number };

const DEEP_BIAS = 4;

const REALISTIC: Weights = {
  uiHeader: 12,
  uiText: 6,
  uiFacts: 2.5,
  uiMetaList: 2.5,
  uiItemList: 2,
  uiSteps: 1.5,
  uiMetrics: 1.2,
  uiChoiceGroup: 1,
  uiProgress: 1.2,
  uiCallout: 1.2,
  uiTable: 1,
  uiChart: 0.8,
  uiSection: 0.8,
  uiRow: 0.8,
  uiStack: 0.4,
  uiColumns: 0.6,
  uiTabs: 0.5,
  uiForm: 0.5,
  uiImage: 0.5,
  uiFile: 0.5,
  uiReference: 0.6,
  uiQuote: 0.4,
  uiProse: 0.5,
  uiDivider: 0.4,
  uiAvatarStack: 0.6,
  uiButton: 1,
  uiMenu: 0.4,
  uiSelect: 0.5,
  uiToggle: 0.5,
  uiTextInput: 3,
  uiDateTimePicker: 1,
  uiAudienceSlot: 0.35,
  uiMenuItem: 5,
  uiMenuSeparator: 0.8,
  uiItemLeading: 2,
  uiItemDescription: 2,
  uiItemTrailing: 2,
  uiHeaderLeading: 3,
  uiHeaderTrailing: 3,
  paragraph: 6,
  heading: 1.5,
  bulletList: 1.5,
  orderedList: 1,
  blockquote: 0.6,
  codeBlock: 0.8,
};

const IN_PARENT: { readonly [parent: string]: Weights } = {
  uiActions: { uiButton: 3, uiAudienceSlot: 0.25, uiMenu: 0.15 },
  uiRow: { uiText: 3, uiAvatarStack: 0.6, uiButton: 1.5, uiMenu: 0.5 },
};

const THEME_BOOSTS: { readonly [Theme in FuzzTheme]: Weights } = {
  deploy: { uiSteps: 3, uiProgress: 2.5, uiFacts: 4 },
  incident: { uiCallout: 3, uiItemList: 3, uiMetaList: 4, uiAvatarStack: 2 },
  poll: { uiChoiceGroup: 10 },
  ticket: { uiFacts: 4, uiMetaList: 4, uiMenu: 2, uiQuote: 1.5 },
  metrics: { uiMetrics: 6, uiChart: 4, uiTable: 2.5 },
};

const INLINE_REALISTIC: Weights = {
  text: 14,
  uiBadge: 1.2,
  uiStatus: 1,
  uiTime: 1,
  uiPerson: 1,
  uiIcon: 0.6,
  uiDuration: 0.5,
  mention: 0.4,
  emoji: 0.4,
  hardBreak: 0.15,
};

const INLINE_CHAOS: Weights = { text: 3 };

export interface EdgeWeightOptions {
  readonly type: NodeType;
  readonly placement: Placement;
  readonly chaos: boolean;
  readonly profile: FuzzProfile;
  readonly theme: FuzzTheme;
}

const isContainer = (type: NodeType) => !(type.isLeaf || type.isTextblock);

const realisticWeight = ({ type, placement, theme }: EdgeWeightOptions) => {
  const base =
    IN_PARENT[placement.parent]?.[type.name] ??
    THEME_BOOSTS[theme][type.name] ??
    REALISTIC[type.name] ??
    1;

  return isContainer(type) ? base * 0.45 ** Math.max(0, placement.depth - 1) : base;
};

const chaosWeight = ({ type, placement, profile }: EdgeWeightOptions) => {
  if (profile === "deep") return DEEP_BIAS ** reachableDepth(type, placement);
  if (profile === "table") return type.name === "uiTable" ? 40 : 1;
  if (profile === "wide") return isContainer(type) ? 0.4 : 1.5;

  return 1;
};

export const edgeWeight = (options: EdgeWeightOptions) =>
  options.chaos ? chaosWeight(options) : realisticWeight(options);

export const inlineWeight = (type: NodeType, chaos: boolean) =>
  (chaos ? INLINE_CHAOS : INLINE_REALISTIC)[type.name] ?? (chaos ? 1 : 0.3);
