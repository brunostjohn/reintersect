import type {
  PanelMoveDirection,
  PanelTabKind,
  PanelTabRow,
  ReorderIntent,
  TabOpenPlan,
} from "./types";
import { m } from "@reintersect/copy/messages";
import {
  PANEL_TAB_LIMIT,
  PANEL_TAB_TITLE_MAX_LENGTH,
  resolveAppendPosition,
  resolveBetweenPosition,
} from "@reintersect/zero/mutations";
import { Array, Option, Order } from "effect";

const UNPLACED = "";

const WHITESPACE_RUN = /\s+/gu;

const REPLACEABLE_KINDS: ReadonlySet<PanelTabKind> = new Set<PanelTabKind>(["subagent"]);

export interface PlanTabOpenOptions {
  readonly tabs: ReadonlyArray<PanelTabRow>;
  readonly kind: PanelTabKind;
  readonly targetId: string | null;
  readonly lastUsed: ReadonlyMap<string, number>;
}

export interface MoveIntentOptions {
  readonly tabs: ReadonlyArray<PanelTabRow>;
  readonly id: string;
  readonly direction: PanelMoveDirection;
}

export const appendPosition = (tabs: ReadonlyArray<PanelTabRow>) =>
  resolveAppendPosition(tabs.at(-1)?.position ?? null, UNPLACED);

const leastRecentlyUsed = ({ tabs, kind, lastUsed }: Omit<PlanTabOpenOptions, "targetId">) =>
  Array.head(
    Array.sort(
      Array.filter(tabs, (tab) => tab.kind === kind),
      Order.combine(
        Order.mapInput(Order.number, ({ id }: PanelTabRow) => lastUsed.get(id) ?? 0),
        Order.mapInput(Order.number, ({ createdAt }: PanelTabRow) => createdAt),
      ),
    ),
  );

export const planTabOpen = ({
  tabs,
  kind,
  targetId,
  lastUsed,
}: PlanTabOpenOptions): TabOpenPlan => {
  const existing = tabs.find((tab) => tab.kind === kind && tab.targetId === targetId);
  const position = appendPosition(tabs);

  if (existing !== undefined) return { type: "reveal", id: existing.id };
  if (tabs.length < PANEL_TAB_LIMIT) return { type: "insert", position };

  const replaced = REPLACEABLE_KINDS.has(kind)
    ? Option.getOrUndefined(leastRecentlyUsed({ tabs, kind, lastUsed }))
    : undefined;

  return replaced === undefined ? { type: "full" } : { type: "insert", position, replaced };
};

export const moveIntent = ({ tabs, id, direction }: MoveIntentOptions): ReorderIntent | null => {
  const index = tabs.findIndex((tab) => tab.id === id);
  const remaining = tabs.filter((tab) => tab.id !== id);
  const insertIndex = direction === "left" ? index - 1 : index + 1;
  const before = remaining[insertIndex - 1] ?? null;
  const after = remaining[insertIndex] ?? null;

  if (index === -1 || insertIndex < 0 || insertIndex > remaining.length) return null;

  return {
    id,
    position: resolveBetweenPosition(before?.position ?? null, after?.position ?? null, UNPLACED),
    beforeId: before?.id ?? null,
    afterId: after?.id ?? null,
  };
};

export const clampTabTitle = (text: string, fallback: string) => {
  const line = text.replace(WHITESPACE_RUN, " ").trim();

  if (line.length === 0) return fallback;
  if (line.length <= PANEL_TAB_TITLE_MAX_LENGTH) return line;

  return m.agents_panel_truncated_title({
    title: line.slice(0, PANEL_TAB_TITLE_MAX_LENGTH - 1).trimEnd(),
  });
};

export const subagentTabTitle = (description: string) =>
  clampTabTitle(description, m.agents_panel_subagent_label());
