export type LabelRole =
  | "title"
  | "chip"
  | "action"
  | "tab"
  | "option"
  | "field"
  | "column"
  | "meta"
  | "description"
  | "cell"
  | "quote"
  | "prose"
  | "body";

export type LabelReveal = "tooltip" | "showMore";

export interface LabelPolicy {
  readonly lines: number;
  readonly reveal: LabelReveal;
}

export interface LabelPolicyOptions {
  readonly role: LabelRole;
  readonly maxLines?: 1 | 2 | 3 | undefined;
}

const TOOLTIP_LABEL: LabelPolicy = { lines: 2, reveal: "tooltip" };

export const LABEL_POLICIES = {
  title: TOOLTIP_LABEL,
  chip: TOOLTIP_LABEL,
  action: TOOLTIP_LABEL,
  tab: TOOLTIP_LABEL,
  option: TOOLTIP_LABEL,
  field: TOOLTIP_LABEL,
  column: TOOLTIP_LABEL,
  meta: TOOLTIP_LABEL,
  description: { lines: 3, reveal: "showMore" },
  cell: { lines: 3, reveal: "showMore" },
  quote: { lines: 6, reveal: "showMore" },
  prose: { lines: 12, reveal: "showMore" },
  body: { lines: Number.POSITIVE_INFINITY, reveal: "showMore" },
} as const satisfies { readonly [Role in LabelRole]: LabelPolicy };

export const labelPolicy = ({ role, maxLines }: LabelPolicyOptions): LabelPolicy =>
  role === "body" && maxLines !== undefined
    ? { lines: maxLines, reveal: "showMore" }
    : LABEL_POLICIES[role];
