import type { queries } from "@reintersect/backend/zero";
import type { QueryResultType, TeamRole, TeamVisibility } from "@reintersect/database/zero";
import type { ColumnDef } from "@tanstack/table-core";
import { renderComponent } from "@reintersect/ui";
import DataTableActions from "$lib/components/teams/membersTable/DataTableActions.svelte";
import RoleSelect from "$lib/components/teams/membersTable/RoleSelect.svelte";
import UserRow from "$lib/components/ui/settings/parts/organisation/membersTable/userRow.svelte";

export const membersTableColumns = (
  slug: string,
  visibility: TeamVisibility,
  myRole: TeamRole,
): ColumnDef<QueryResultType<typeof queries.circles.members>[number]>[] => [
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) =>
      renderComponent(UserRow, {
        firstName: row?.original?.member?.user?.firstName ?? "",
        lastName: row?.original?.member?.user?.lastName ?? "",
        id: row.original?.member?.id ?? "",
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
        myRole,
      }),
  },
  {
    id: "actions",
    cell: ({ row }) =>
      renderComponent(DataTableActions, {
        id: row.original?.member?.id ?? "",
        slug,
        visibility,
      }),
  },
];

export { default as MembersTable } from "./DataTable.svelte";
