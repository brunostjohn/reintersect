export const filterEquals = (field: string, value: string) => `${field} = ${JSON.stringify(value)}`;

export const filterExcludingIds = (parentFilter: string, documentIds: ReadonlyArray<string>) =>
  documentIds.length === 0
    ? parentFilter
    : `${parentFilter} AND id NOT IN [${documentIds.map((id) => JSON.stringify(id)).join(", ")}]`;
