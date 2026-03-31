import type { queries } from "@reintersect/backend/zero";
import type { QueryResultType } from "@reintersect/database/zero";
import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import DataTableActions from "$lib/components/teams/membersTable/DataTableActions.svelte";
import RoleSelect from "$lib/components/teams/membersTable/RoleSelect.svelte";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";
import { wrapApollo } from "$lib/utils";

export const membersTableColumns = (
  slug: string,
): ColumnDef<QueryResultType<typeof queries.circles.members>[number]>[] => [
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row?.original?.member?.user?.firstName ?? "",
        lastName: row?.original?.member?.user?.lastName ?? "",
        image: wrapApollo(row?.original?.member?.user?.image) ?? undefined,
        id: row.original.id,
      }),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => row?.original?.member?.user?.email,
  },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) =>
      renderComponent(RoleSelect, {
        value: row.original?.role,
        id: row.original?.member?.id ?? "",
        slug,
      }),
  },
  {
    id: "actions",
    cell: ({ row }) =>
      renderComponent(DataTableActions, {
        id: row.original?.member?.id ?? "",
        slug,
      }),
  },
];

export { default as MembersTable } from "./DataTable.svelte";
