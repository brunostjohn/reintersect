interface CachedItem<Item> {
  readonly key: string;
  readonly item: Item;
}

export interface RowItemOptions<Row, Item> {
  readonly row: Row;
  readonly key: string;
  readonly build: (row: Row) => Item;
}

export const rowItemCache = <Row extends object, Item>() => {
  const cache = new WeakMap<Row, CachedItem<Item>>();

  return ({ row, key, build }: RowItemOptions<Row, Item>) => {
    const cached = cache.get(row);

    if (cached?.key === key) return cached.item;

    const item = build(row);

    cache.set(row, { key, item });

    return item;
  };
};
