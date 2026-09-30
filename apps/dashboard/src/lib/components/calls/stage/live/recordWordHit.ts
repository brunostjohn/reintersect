const RECORD_WORD_ATTRIBUTE = "data-record-word";

const LINE_DISTANCE_WEIGHT = 4;

export interface RecordPoint {
  readonly x: number;
  readonly y: number;
}

export const recordWordElement = (container: HTMLElement, index: number) =>
  container.querySelector<HTMLElement>(`[${RECORD_WORD_ATTRIBUTE}="${index}"]`);

const distance = (rect: DOMRect, { x, y }: RecordPoint) => {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);

  return dy * LINE_DISTANCE_WEIGHT + dx;
};

export const nearestRecordWord = (container: HTMLElement, point: RecordPoint) =>
  Array.from(container.querySelectorAll<HTMLElement>(`[${RECORD_WORD_ATTRIBUTE}]`)).reduce<{
    readonly index: number | null;
    readonly score: number;
  }>(
    (nearest, element) => {
      const score = distance(element.getBoundingClientRect(), point);
      const index = Number(element.getAttribute(RECORD_WORD_ATTRIBUTE));

      return score < nearest.score && Number.isInteger(index) ? { index, score } : nearest;
    },
    { index: null, score: Number.POSITIVE_INFINITY },
  ).index;
