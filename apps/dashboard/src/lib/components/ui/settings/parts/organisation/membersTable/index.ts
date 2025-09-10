import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import { wrapApollo } from "$lib/utils";
import UserRow from "./userRow.svelte";
import DataTableActions from "./dataTableActions.svelte";
import RoleSelect from "./roleSelect.svelte";
import type { OrgMembersResult } from "@reintersect/backend/zeroSchema";

export const membersTableColumns: (
  limit: number,
  page: number,
  search: string
) => ColumnDef<OrgMembersResult[number]>[] = (limit, page, search) => [
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row?.original?.user?.firstName,
        lastName: row?.original?.user?.lastName,
        image: wrapApollo(row?.original?.user?.image),
        id: row.original.id,
      }),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row?.original?.user?.email,
  },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) =>
      renderComponent(RoleSelect, {
        value: row.original.member.role,
        id: row.original.member.id,
        limit,
        page,
        search,
      }),
  },
  {
    id: "actions",
    cell: ({
      row: {
        original: { id },
      },
    }) => renderComponent(DataTableActions, { id, limit, page, search }),
  },
];

export { default as MembersTable } from "./dataTable.svelte";
