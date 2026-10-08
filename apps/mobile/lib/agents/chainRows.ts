import type { HarnessStepPart, HarnessSubagentStep, HarnessView, TurnChainItem } from "./types";
import { Array, Option } from "effect";
import { harnessView } from "./harnessItems";
import { groupRuns } from "./subagentGroups";

export interface ChainItemRow {
  readonly kind: "item";
  readonly key: string;
  readonly item: TurnChainItem;
  readonly view: HarnessView | undefined;
}

export interface GroupedSubagent {
  readonly item: TurnChainItem;
  readonly part: HarnessStepPart;
  readonly step: HarnessSubagentStep;
}

export interface SubagentGroupRow {
  readonly kind: "subagents";
  readonly key: string;
  readonly members: readonly GroupedSubagent[];
}

export type ChainRow = ChainItemRow | SubagentGroupRow;

interface ChainRowsOptions {
  readonly harness: boolean;
  readonly live: boolean;
}

export const itemDetailId = (item: TurnChainItem) =>
  !item.local && "hasDetail" in item.preview && item.preview.hasDetail ? item.key : undefined;

const subagentOf = ({ item, view }: ChainItemRow) =>
  view?.kind === "step" && view.part.step.kind === "subagent"
    ? Option.some<GroupedSubagent>({ item, part: view.part, step: view.part.step })
    : Option.none();

const isSubagentRow = (row: ChainItemRow) => Option.isSome(subagentOf(row));

export const chainRows = (
  items: readonly TurnChainItem[],
  { harness, live }: ChainRowsOptions,
): readonly ChainRow[] => {
  const rows = Array.filterMap(items, (item) => {
    const view = harness ? Option.getOrUndefined(harnessView(item.part, { live })) : undefined;

    return view?.kind === "hidden"
      ? Option.none()
      : Option.some<ChainItemRow>({ kind: "item", key: item.key, item, view });
  });

  return Array.map(groupRuns(rows, isSubagentRow), (run): ChainRow => {
    const [first] = run;

    if (run.length === 1 && first !== undefined) return first;

    return {
      kind: "subagents",
      key: `subagents-${first?.key ?? ""}`,
      members: Array.getSomes(Array.map(run, subagentOf)),
    };
  });
};
