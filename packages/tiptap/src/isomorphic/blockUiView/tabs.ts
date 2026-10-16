import { Array, Number, Option } from "effect";

export interface TabsOverflow {
  readonly visible: ReadonlyArray<number>;
  readonly overflow: ReadonlyArray<number>;
}

export interface TabsOverflowOptions {
  readonly widths: ReadonlyArray<number>;
  readonly available: number;
  readonly selected: number;
  readonly moreWidth: number;
}

const visibleTabs = ({ widths, available, selected, moreWidth }: TabsOverflowOptions) => {
  const indices = Array.map(widths, (_, index) => index);
  const reach = Array.scan(widths, 0, (sum, width) => sum + width);
  const fitting = (room: number) =>
    Option.getOrElse(
      Array.findLastIndex(reach, (sum) => sum <= room),
      () => 0,
    );
  const shown = fitting(available - moreWidth);

  if (selected < shown || widths[selected] === undefined) return Array.take(indices, shown);

  const kept = Math.min(shown - 1, fitting(available - moreWidth - widths[selected]));

  return [...Array.take(indices, Math.max(0, kept)), selected];
};

export const tabsOverflow = (options: TabsOverflowOptions): TabsOverflow => {
  const indices = Array.map(options.widths, (_, index) => index);
  if (Number.sumAll(options.widths) <= options.available) return { visible: indices, overflow: [] };

  const visible = visibleTabs(options);

  return { visible, overflow: Array.filter(indices, (index) => !Array.contains(visible, index)) };
};
