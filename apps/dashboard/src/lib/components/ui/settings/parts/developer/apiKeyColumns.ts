import type { ColumnDef, FilterFn } from "@tanstack/table-core";
import type { ApiKeyStatus, ApiKeyTableRow } from "./types";
import { m } from "@reintersect/copy/messages";

const matchesSelectedValues: FilterFn<ApiKeyTableRow> = (row, columnId, filterValue) => {
  if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
  return filterValue.some((value) => value === row.getValue(columnId));
};

export const getApiKeyColumns = () =>
  [
    {
      accessorKey: "name",
      header: m.settings_user_api_keys_column_name(),
      enableSorting: false,
    },
    {
      accessorKey: "maskedKey",
      header: m.settings_user_api_keys_column_key(),
      enableSorting: false,
    },
    {
      accessorKey: "lastUsedAt",
      header: m.settings_user_api_keys_column_last_used(),
      sortingFn: (rowA, rowB, columnId) =>
        (rowA.getValue<number | null>(columnId) ?? -1) -
        (rowB.getValue<number | null>(columnId) ?? -1),
    },
    {
      accessorKey: "access",
      header: m.common_labels_access(),
      filterFn: matchesSelectedValues,
    },
    {
      accessorKey: "status",
      header: m.settings_user_api_keys_column_status(),
      filterFn: matchesSelectedValues,
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
    },
  ] satisfies ColumnDef<ApiKeyTableRow>[];

export const getApiKeyColumnClass = (columnId: string) => {
  switch (columnId) {
    case "name":
      return "min-w-0 p-0 @4xl/api-keys:p-2";
    case "maskedKey":
      return "col-span-2 min-w-0 p-0 @4xl/api-keys:p-2";
    case "lastUsedAt":
      return "col-span-2 p-0 text-sm @4xl/api-keys:p-2";
    case "access":
      return "col-span-2 p-0 text-sm @4xl/api-keys:p-2";
    case "status":
      return "col-span-2 p-0 @4xl/api-keys:p-2";
    case "actions":
      return "col-start-2 row-start-1 p-0 text-right @4xl/api-keys:w-14 @4xl/api-keys:p-2";
    default:
      return "";
  }
};

export const getApiKeyStatusDotClass = (status: ApiKeyStatus) => {
  switch (status) {
    case "Active":
      return "bg-emerald-500";
    case "Expired":
      return "bg-amber-500";
    case "Revoked":
      return "bg-destructive";
  }
};
