import { Array } from "effect";

export interface MentionListHeightOptions {
  readonly heights: ReadonlyArray<number>;
  readonly limit: number;
  readonly contentHeight: number | null;
  readonly padding: number;
  readonly rowEstimate: number;
}

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);

const fittedRows = (heights: ReadonlyArray<number>, room: number) =>
  heights.reduce(
    (total, height) =>
      total.open && total.sum + height <= room
        ? { open: true, sum: total.sum + height }
        : { open: false, sum: total.sum },
    { open: true, sum: 0 },
  ).sum;

export const mentionListHeight = ({
  heights,
  limit,
  contentHeight,
  padding,
  rowEstimate,
}: MentionListHeightOptions) => {
  const content =
    contentHeight ?? sum(heights.map((height) => (height > 0 ? height : rowEstimate))) + padding;

  if (content <= limit) return content;

  const room = limit - padding;
  const measured = Array.takeWhile(heights, (height) => height > 0);
  const known = measured.length === heights.length || sum(measured) > room;
  const fitted = fittedRows(measured, room);

  return known && fitted > 0 ? fitted + padding : limit;
};
