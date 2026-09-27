export const filterEquals = (field: string, value: string) => `${field} = ${JSON.stringify(value)}`;

export interface FilterExcludingValuesOptions {
  readonly field: string;
  readonly parentFilter: string;
  readonly values: ReadonlyArray<string>;
}

export const filterExcludingValues = ({
  field,
  parentFilter,
  values,
}: FilterExcludingValuesOptions) =>
  values.length === 0
    ? parentFilter
    : `${parentFilter} AND ${field} NOT IN [${values.map((value) => JSON.stringify(value)).join(", ")}]`;

export const filterExcludingIds = (parentFilter: string, documentIds: ReadonlyArray<string>) =>
  filterExcludingValues({ field: "id", parentFilter, values: documentIds });
