import type { queries } from "@reintersect/backend/zero";
import type { QueryResultType } from "@reintersect/database/zero";
import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import DataTableActions from "$lib/components/ui/settings/parts/organisation/membersTable/dataTableActions.svelte";
import RoleSelect from "$lib/components/ui/settings/parts/organisation/membersTable/roleSelect.svelte";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";
import { wrapApollo } from "$lib/utils";

export const membersTableColumns: () => ColumnDef<
  QueryResultType<typeof queries.orgs.orgMembers>[number]
>[] = () => [
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row.original.user?.firstName ?? "",
        lastName: row.original.user?.lastName ?? "",
        image: wrapApollo(row.original.user?.image),
        id: row.original.id,
      }),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row.original.user?.email,
  },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) =>
      renderComponent(RoleSelect, {
        value: row.original.role as "admin" | "member",
        id: row.original.id,
      }),
  },
  {
    id: "actions",
    cell: ({
      row: {
        original: { id },
      },
    }) => renderComponent(DataTableActions, { id }),
  },
];
