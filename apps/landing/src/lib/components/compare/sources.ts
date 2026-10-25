import { COMPARE_SOURCES } from "$lib/copy/compare";

export const sourceAnchor = (id: string) => `compare-source-${id}`;

const SOURCE_NUMBERS = new Map(COMPARE_SOURCES.map((source, index) => [source.id, index + 1]));

export const citationsFor = (ids: readonly string[]) =>
  ids.flatMap((id) => {
    const number = SOURCE_NUMBERS.get(id);

    return number === undefined ? [] : [{ id, number, anchor: sourceAnchor(id) }];
  });
