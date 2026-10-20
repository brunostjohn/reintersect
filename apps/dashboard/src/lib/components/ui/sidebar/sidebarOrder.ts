interface SidebarOrderOptions<T> {
  readonly rows: ReadonlyArray<T>;
  readonly previousIds: ReadonlyArray<string>;
  readonly key: (row: T) => string;
}

export const preserveSidebarOrder = <T>({ rows, previousIds, key }: SidebarOrderOptions<T>) => {
  const rowsById = new Map(rows.map((row) => [key(row), row]));
  const previous = new Set(previousIds);

  return [
    ...rows.filter((row) => !previous.has(key(row))),
    ...previousIds.flatMap((id) => {
      const row = rowsById.get(id);

      return row === undefined ? [] : [row];
    }),
  ];
};
