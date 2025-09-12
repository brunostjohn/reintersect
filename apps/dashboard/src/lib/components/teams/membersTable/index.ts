import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";
import RoleSelect from "./RoleSelect.svelte";
import DataTableActions from "./DataTableActions.svelte";
import type { CircleMembersResult } from "@reintersect/backend/zeroSchema";
import { wrapApollo } from "$lib/utils";

export const membersTableColumns = (
  slug: string,
  limit: number,
  page: number
): ColumnDef<CircleMembersResult[number]>[] => [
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
        value: row.original.role,
        id: row.original.member?.id,
        teamMemberId: row.original.id,
        slug,
        limit,
        page,
      }),
  },
  {
    id: "actions",
    cell: ({ row }) =>
      renderComponent(DataTableActions, {
        id: row.original.member?.id,
        teamMemberId: row.original.id,
        slug,
        limit,
        page,
      }),
  },
];

export { default as MembersTable } from "./DataTable.svelte";
