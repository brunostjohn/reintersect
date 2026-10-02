import type { PanelTabKind } from "./tabKinds.ts";
import type { PanelTabRow, TabOpenPlan } from "./types.ts";
import { PANEL_TAB_LIMIT } from "@reintersect/zero/mutations";
import { Array, Option, Order } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { resolveDrop } from "$lib/dnd/sortable";

const REPLACEABLE_KINDS: ReadonlySet<PanelTabKind> = new Set<PanelTabKind>(["subagent"]);

export interface PlanTabOpenOptions {
  readonly tabs: ReadonlyArray<PanelTabRow>;
  readonly kind: PanelTabKind;
  readonly targetId: string | null;
  readonly id: string;
  readonly lastUsed: ReadonlyMap<string, number>;
}

export interface LeastRecentlyUsedOptions {
  readonly tabs: ReadonlyArray<PanelTabRow>;
  readonly kind: PanelTabKind;
  readonly lastUsed: ReadonlyMap<string, number>;
}

export const leastRecentlyUsedTab = ({ tabs, kind, lastUsed }: LeastRecentlyUsedOptions) =>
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
  id,
  lastUsed,
}: PlanTabOpenOptions): TabOpenPlan => {
  const existing = tabs.find((tab) => tab.kind === kind && tab.targetId === targetId);
  const position = generateKeyBetween(tabs.at(-1)?.position ?? null, null);

  if (existing !== undefined) return { type: "reveal", id: existing.id };
  if (tabs.length < PANEL_TAB_LIMIT) return { type: "insert", position };

  const replaced = REPLACEABLE_KINDS.has(kind)
    ? Option.getOrUndefined(leastRecentlyUsedTab({ tabs, kind, lastUsed }))
    : undefined;

  if (replaced === undefined) return { type: "full" };

  const next = tabs[tabs.indexOf(replaced) + 1];
  const move =
    next === undefined
      ? undefined
      : resolveDrop({
          items: [...tabs.filter((tab) => tab.id !== replaced.id), { id, position }],
          draggedId: id,
          targetId: next.id,
          dropPosition: "before",
        });

  return { type: "insert", position, replaced, move: move ?? undefined };
};
