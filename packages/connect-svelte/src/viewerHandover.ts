import type { VirtualItem, VirtualizerOptions } from "@reintersect/virtual-svelte";
import { Array, Option, pipe } from "effect";

const FLOW_ROW_SELECTOR = ":scope > [data-vrow-key]";

type MeasureElement = NonNullable<VirtualizerOptions<HTMLElement, HTMLElement>["measureElement"]>;

export const measureBorderBox: MeasureElement = (element, entry, instance) => {
  const box = entry?.borderBoxSize[0];
  if (box !== undefined) return box.blockSize;

  const key = instance.options.getItemKey(instance.indexFromElement(element));

  return instance.itemSizeCache.get(key) ?? element.getBoundingClientRect().height;
};

interface ScrollMarginOptions {
  readonly list: HTMLElement;
  readonly scroller: HTMLElement;
}

export const scrollMarginOf = ({ list, scroller }: ScrollMarginOptions) =>
  list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;

interface FlowMeasurementOptions {
  readonly list: HTMLElement;
  readonly margin: number;
  readonly indexOfKey: (key: string) => number;
}

export const flowMeasurements = ({ list, margin, indexOfKey }: FlowMeasurementOptions) => {
  const origin = list.getBoundingClientRect().top;

  return Array.filterMap(Array.fromIterable(list.querySelectorAll(FLOW_ROW_SELECTOR)), (node) => {
    const { top, height } = node.getBoundingClientRect();
    const start = margin + top - origin;

    return pipe(
      Option.fromNullable(node.getAttribute("data-vrow-key")),
      Option.filter((key) => height > 0 && indexOfKey(key) >= 0),
      Option.map(
        (key): VirtualItem => ({
          key,
          index: indexOfKey(key),
          start,
          size: height,
          end: start + height,
          lane: 0,
        }),
      ),
    );
  });
};
