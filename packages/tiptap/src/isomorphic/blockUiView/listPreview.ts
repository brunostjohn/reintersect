export const LIST_PREVIEW_LIMIT = 30;

export const LIST_PREVIEW_SIZE = 25;

export const isListPreviewed = (count: number) => count > LIST_PREVIEW_LIMIT;

interface ListPreviewOptions<Item> {
  readonly items: ReadonlyArray<Item>;
  readonly expanded: boolean;
}

export const listPreviewOf = <Item>({ items, expanded }: ListPreviewOptions<Item>) =>
  expanded || !isListPreviewed(items.length) ? items : items.slice(0, LIST_PREVIEW_SIZE);
